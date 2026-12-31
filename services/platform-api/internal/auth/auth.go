// Package auth verifies Keycloak access tokens and exposes the user and roles to handlers.
package auth

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strings"

	"github.com/coreos/go-oidc/v3/oidc"
)

type User struct {
	Name  string
	Roles []string
}

func (u User) Has(role string) bool {
	return slices.Contains(u.Roles, role) || slices.Contains(u.Roles, "platform-admin")
}

// WorkRoles are the roles that can change things; viewer and Keycloak's own default roles can't.
var WorkRoles = []string{"pm", "design-lead", "tech-lead", "service-owner", "sre", "platform-admin"}

// ReadOnly says the user has no role that can change anything: a viewer, or someone with no role yet.
// It doesn't count roles, since Keycloak adds its own (default-roles-…, offline_access) to every token.
func (u User) ReadOnly() bool {
	return !slices.ContainsFunc(WorkRoles, func(r string) bool { return slices.Contains(u.Roles, r) })
}

type Verifier interface {
	Verify(ctx context.Context, raw string) (User, error)
}

// OIDC verifies tokens against the issuer's keys. The JWKS URL can differ from the issuer
// (in the cluster, keys are fetched from the internal Keycloak service; tokens name the public URL).
type OIDC struct {
	verifier *oidc.IDTokenVerifier
	clientID string
}

func NewOIDC(ctx context.Context, issuer, jwksURL, clientID string) *OIDC {
	keys := oidc.NewRemoteKeySet(ctx, jwksURL)
	return &OIDC{verifier: oidc.NewVerifier(issuer, keys, &oidc.Config{SkipClientIDCheck: true}), clientID: clientID}
}

func (o *OIDC) Verify(ctx context.Context, raw string) (User, error) {
	tok, err := o.verifier.Verify(ctx, raw)
	if err != nil {
		return User{}, err
	}
	var c struct {
		Username    string `json:"preferred_username"`
		AZP         string `json:"azp"`
		RealmAccess struct {
			Roles []string `json:"roles"`
		} `json:"realm_access"`
	}
	if err := tok.Claims(&c); err != nil {
		return User{}, err
	}
	if c.AZP != o.clientID {
		return User{}, errors.New("token was issued to another client")
	}
	if c.Username == "" {
		return User{}, errors.New("token has no username")
	}
	return User{Name: c.Username, Roles: c.RealmAccess.Roles}, nil
}

type ctxKey struct{}

func FromContext(ctx context.Context) (User, bool) {
	u, ok := ctx.Value(ctxKey{}).(User)
	return u, ok
}

func WithUser(ctx context.Context, u User) context.Context {
	return context.WithValue(ctx, ctxKey{}, u)
}

// Middleware rejects requests without a valid bearer token.
func Middleware(v Verifier, unauthorized func(http.ResponseWriter, string)) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			h := r.Header.Get("Authorization")
			raw, ok := strings.CutPrefix(h, "Bearer ")
			if !ok || raw == "" {
				unauthorized(w, "missing bearer token")
				return
			}
			u, err := v.Verify(r.Context(), raw)
			if err != nil {
				unauthorized(w, "invalid token")
				return
			}
			next.ServeHTTP(w, r.WithContext(WithUser(r.Context(), u)))
		})
	}
}
