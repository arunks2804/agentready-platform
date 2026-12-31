// sandbox-controller has four commands, all in one image:
//
//	serve          the controller: creates and removes sandbox pods (the only part of Shipyard that may)
//	proxy          the sandboxes' package proxy: their only way out, to package registries
//	tools          the tool API inside a sandbox (started by the sandbox pod)
//	install-tools  copies this binary into a sandbox's shared folder (the sandbox pod's init container)
package main

import (
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strconv"
	"syscall"
	"time"

	"github.com/arunks2804/agentready-platform/services/sandbox-controller/internal/controller"
	"github.com/arunks2804/agentready-platform/services/sandbox-controller/internal/proxy"
	"github.com/arunks2804/agentready-platform/services/sandbox-controller/internal/tools"
)

func main() {
	log := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	cmd := "serve"
	args := os.Args[1:]
	if len(args) > 0 {
		cmd, args = args[0], args[1:]
	}
	var err error
	switch cmd {
	case "serve":
		err = serve(log)
	case "proxy":
		err = runProxy(log)
	case "tools":
		err = runTools(args)
	case "install-tools":
		err = installTools(args)
	default:
		err = fmt.Errorf("unknown command %q", cmd)
	}
	if err != nil {
		log.Error(cmd+" stopped", "error", err.Error())
		os.Exit(1)
	}
}

func env(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}

func serve(log *slog.Logger) error {
	ns := env("SANDBOX_NAMESPACE", "sandboxes")
	kube, err := controller.InCluster(ns)
	if err != nil {
		return err
	}
	s := &controller.Server{
		Cluster: kube,
		Log:     log,
		Key:     os.Getenv("SANDBOX_KEY"),
		Pods: controller.PodConfig{
			ToolsImage:      env("TOOLS_IMAGE", ""),
			ToolsPullPolicy: env("TOOLS_PULL_POLICY", "IfNotPresent"),
			ProxyURL:        env("PACKAGE_PROXY_URL", "http://package-proxy."+ns+".svc:3128"),
		},
	}
	if s.Key == "" {
		return errors.New("SANDBOX_KEY is required (only pipeline-worker may use this service)")
	}
	if s.Pods.ToolsImage == "" {
		return errors.New("TOOLS_IMAGE is required (this service's own image)")
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	defer stop()
	go func() {
		t := time.NewTicker(time.Minute)
		defer t.Stop()
		for {
			s.Reap(ctx)
			select {
			case <-ctx.Done():
				return
			case <-t.C:
			}
		}
	}()
	return listen(ctx, ":"+env("PORT", "8080"), s.Routes())
}

func runProxy(log *slog.Logger) error {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	defer stop()
	return listen(ctx, ":"+env("PORT", "3128"), &proxy.Proxy{Allow: proxy.DefaultAllow, Log: log})
}

func runTools(args []string) error {
	fs := flag.NewFlagSet("tools", flag.ContinueOnError)
	root := fs.String("root", "/work/repo", "the repository folder")
	port := fs.Int("port", 7070, "port")
	if err := fs.Parse(args); err != nil {
		return err
	}
	for _, d := range []string{*root, filepath.Join(filepath.Dir(*root), "home"), filepath.Join(filepath.Dir(*root), "tmp")} {
		if err := os.MkdirAll(d, 0o755); err != nil {
			return err
		}
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	defer stop()
	return listen(ctx, ":"+strconv.Itoa(*port), (&tools.Server{Root: *root}).Routes())
}

func installTools(args []string) error {
	if len(args) != 1 {
		return errors.New("usage: install-tools <destination>")
	}
	self, err := os.Executable()
	if err != nil {
		return err
	}
	in, err := os.Open(self)
	if err != nil {
		return err
	}
	defer func() { _ = in.Close() }()
	out, err := os.OpenFile(args[0], os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o555)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		_ = out.Close()
		return err
	}
	return out.Close()
}

func listen(ctx context.Context, addr string, h http.Handler) error {
	srv := &http.Server{Addr: addr, Handler: h, ReadHeaderTimeout: 10 * time.Second}
	go func() {
		<-ctx.Done()
		sctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		_ = srv.Shutdown(sctx)
	}()
	if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	return nil
}
