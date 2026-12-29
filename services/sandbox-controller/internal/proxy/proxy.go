// Package proxy is the sandboxes' only way out: an HTTPS (CONNECT) proxy that reaches package registries and nothing
// else. Code in a sandbox can install libraries, but can't send data to any other site, reach the cluster or reach
// the computer Shipyard runs on.
package proxy

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"
)

// DefaultAllow are the package registries sandboxes may use (exact hosts, port 443 only).
var DefaultAllow = []string{
	"registry.npmjs.org", "registry.yarnpkg.com", // npm, yarn
	"pypi.org", "files.pythonhosted.org", // pip, uv
	"proxy.golang.org", "sum.golang.org", // Go modules
}

const MaxTunnel = 30 * time.Minute

type Resolver func(ctx context.Context, host string) ([]net.IP, error)

type Proxy struct {
	Allow   []string
	Resolve Resolver // nil uses the system resolver
	Dial    func(ctx context.Context, network, addr string) (net.Conn, error)
	Log     *slog.Logger
}

func (p *Proxy) allowed(host string) bool {
	return slices.Contains(p.Allow, strings.ToLower(strings.TrimSuffix(host, ".")))
}

func (p *Proxy) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet && r.URL.Path == "/healthz" && r.URL.Host == "" {
		_, _ = io.WriteString(w, "ok\n")
		return
	}
	if r.Method != http.MethodConnect {
		http.Error(w, "only HTTPS through CONNECT is allowed", http.StatusMethodNotAllowed)
		return
	}
	host, port, err := net.SplitHostPort(r.Host)
	if err != nil || port != "443" || !p.allowed(host) {
		p.log("blocked", host)
		http.Error(w, host+" isn't a package registry this sandbox may use", http.StatusForbidden)
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()
	ip, err := p.publicIP(ctx, host)
	if err != nil {
		p.log("blocked", host)
		http.Error(w, err.Error(), http.StatusForbidden)
		return
	}
	dial := p.Dial
	if dial == nil {
		dial = (&net.Dialer{Timeout: 10 * time.Second}).DialContext
	}
	// Connect to the address that was checked, never to a fresh look-up of the name.
	up, err := dial(ctx, "tcp", net.JoinHostPort(ip.String(), port))
	if err != nil {
		http.Error(w, "couldn't reach "+host, http.StatusBadGateway)
		return
	}
	hj, ok := w.(http.Hijacker)
	if !ok {
		_ = up.Close()
		http.Error(w, "can't tunnel", http.StatusInternalServerError)
		return
	}
	down, buf, err := hj.Hijack()
	if err != nil {
		_ = up.Close()
		return
	}
	p.log("allowed", host)
	// A download may take a while, but a tunnel never stays open longer than a sandbox lives.
	deadline := time.Now().Add(MaxTunnel)
	_ = up.SetDeadline(deadline)
	_ = down.SetDeadline(deadline)
	_, _ = io.WriteString(down, "HTTP/1.1 200 Connection Established\r\n\r\n")
	if n := buf.Reader.Buffered(); n > 0 {
		b, _ := buf.Reader.Peek(n)
		_, _ = up.Write(b)
	}
	pipe(up, down)
}

func (p *Proxy) publicIP(ctx context.Context, host string) (net.IP, error) {
	resolve := p.Resolve
	if resolve == nil {
		resolve = func(ctx context.Context, h string) ([]net.IP, error) {
			return net.DefaultResolver.LookupIP(ctx, "ip", h)
		}
	}
	ips, err := resolve(ctx, host)
	if err != nil || len(ips) == 0 {
		return nil, errors.New("couldn't look up " + host)
	}
	for _, ip := range ips {
		if !ip.IsGlobalUnicast() || ip.IsPrivate() || ip.IsLoopback() || ip.IsLinkLocalUnicast() || isShared(ip) {
			return nil, errors.New(host + " resolves to a non-public address")
		}
	}
	return ips[0], nil
}

// isShared is 100.64.0.0/10 (carrier-grade NAT), which IsPrivate doesn't cover.
func isShared(ip net.IP) bool {
	v4 := ip.To4()
	return v4 != nil && v4[0] == 100 && v4[1]&0xc0 == 64
}

func pipe(a, b net.Conn) {
	var wg sync.WaitGroup
	wg.Add(2)
	cp := func(dst, src net.Conn) {
		defer wg.Done()
		_, _ = io.Copy(dst, src)
		if c, ok := dst.(interface{ CloseWrite() error }); ok {
			_ = c.CloseWrite()
		} else {
			_ = dst.Close()
		}
	}
	go cp(a, b)
	go cp(b, a)
	wg.Wait()
	_ = a.Close()
	_ = b.Close()
}

func (p *Proxy) log(what, host string) {
	if p.Log != nil {
		p.Log.Info("sandbox egress", "decision", what, "host", host)
	}
}
