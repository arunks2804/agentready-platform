package proxy

import (
	"bufio"
	"context"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// connect sends CONNECT host:port through the proxy and returns the status line.
func connect(t *testing.T, proxyAddr, target string) (string, net.Conn) {
	t.Helper()
	c, err := net.Dial("tcp", proxyAddr)
	if err != nil {
		t.Fatal(err)
	}
	_, _ = io.WriteString(c, "CONNECT "+target+" HTTP/1.1\r\nHost: "+target+"\r\n\r\n")
	line, err := bufio.NewReader(c).ReadString('\n')
	if err != nil {
		t.Fatal(err)
	}
	return strings.TrimSpace(line), c
}

func newProxy(t *testing.T, ips map[string]string, upstream string) string {
	t.Helper()
	p := &Proxy{
		Allow: []string{"registry.npmjs.org", "private.example"},
		Resolve: func(_ context.Context, h string) ([]net.IP, error) {
			return []net.IP{net.ParseIP(ips[h])}, nil
		},
		// Every allowed connection goes to the fake upstream, whatever address was checked.
		Dial: func(ctx context.Context, network, _ string) (net.Conn, error) {
			return (&net.Dialer{}).DialContext(ctx, network, upstream)
		},
	}
	ts := httptest.NewServer(p)
	t.Cleanup(ts.Close)
	return strings.TrimPrefix(ts.URL, "http://")
}

func echoServer(t *testing.T) string {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = l.Close() })
	go func() {
		for {
			c, err := l.Accept()
			if err != nil {
				return
			}
			go func() { _, _ = io.Copy(c, c); _ = c.Close() }()
		}
	}()
	return l.Addr().String()
}

func TestAllowsAPackageRegistry(t *testing.T) {
	addr := newProxy(t, map[string]string{"registry.npmjs.org": "104.16.1.1"}, echoServer(t))
	status, c := connect(t, addr, "registry.npmjs.org:443")
	defer func() { _ = c.Close() }()
	if !strings.Contains(status, "200") {
		t.Fatalf("status = %q", status)
	}
	_, _ = io.WriteString(c, "ping")
	buf := make([]byte, 4)
	if _, err := io.ReadFull(c, buf); err != nil || string(buf) != "ping" {
		t.Fatalf("tunnel: %q %v", buf, err)
	}
}

func TestBlocksOtherSitesPortsAndPrivateAddresses(t *testing.T) {
	addr := newProxy(t, map[string]string{"registry.npmjs.org": "104.16.1.1", "private.example": "10.0.0.5", "evil.example": "1.2.3.4"}, echoServer(t))
	for _, target := range []string{"evil.example:443", "registry.npmjs.org:80", "registry.npmjs.org:22", "private.example:443", "10.43.0.1:443"} {
		status, c := connect(t, addr, target)
		_ = c.Close()
		if !strings.Contains(status, "403") {
			t.Errorf("%s: status = %q, want 403", target, status)
		}
	}
}

func TestOnlyConnectIsAllowed(t *testing.T) {
	addr := newProxy(t, nil, echoServer(t))
	res, err := http.Get("http://" + addr + "/http://registry.npmjs.org/")
	if err != nil {
		t.Fatal(err)
	}
	_ = res.Body.Close()
	if res.StatusCode != http.StatusMethodNotAllowed {
		t.Fatalf("status = %d", res.StatusCode)
	}
}

func TestSharedAddressSpaceIsNotPublic(t *testing.T) {
	if !isShared(net.ParseIP("100.64.1.1")) || isShared(net.ParseIP("100.128.0.1")) {
		t.Fatal("100.64.0.0/10 check is wrong")
	}
}
