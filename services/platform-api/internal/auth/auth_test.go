package auth

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"encoding/json"
	"math/big"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/go-jose/go-jose/v4"
	"github.com/stretchr/testify/require"
)

const issuer = "http://localhost:8080/auth/realms/agentready"

func keyServer(t *testing.T) (*rsa.PrivateKey, *httptest.Server) {
	k, err := rsa.GenerateKey(rand.Reader, 2048)
	require.NoError(t, err)
	jwks := map[string]any{"keys": []map[string]string{{
		"kty": "RSA", "kid": "k1", "alg": "RS256", "use": "sig",
		"n": base64.RawURLEncoding.EncodeToString(k.N.Bytes()),
		"e": base64.RawURLEncoding.EncodeToString(big.NewInt(int64(k.E)).Bytes()),
	}}}
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _ = json.NewEncoder(w).Encode(jwks) }))
	t.Cleanup(srv.Close)
	return k, srv
}

func sign(t *testing.T, k *rsa.PrivateKey, claims map[string]any) string {
	s, err := jose.NewSigner(jose.SigningKey{Algorithm: jose.RS256, Key: k}, (&jose.SignerOptions{}).WithHeader("kid", "k1"))
	require.NoError(t, err)
	b, _ := json.Marshal(claims)
	jws, err := s.Sign(b)
	require.NoError(t, err)
	out, err := jws.CompactSerialize()
	require.NoError(t, err)
	return out
}

func claims(over map[string]any) map[string]any {
	c := map[string]any{
		"iss": issuer, "aud": "account", "azp": "agentready-web", "preferred_username": "priya",
		"exp": time.Now().Add(time.Hour).Unix(), "iat": time.Now().Unix(),
		"realm_access": map[string]any{"roles": []string{"pm"}},
	}
	for k, v := range over {
		c[k] = v
	}
	return c
}

func TestVerify(t *testing.T) {
	k, srv := keyServer(t)
	v := NewOIDC(context.Background(), issuer, srv.URL, "agentready-web")
	u, err := v.Verify(context.Background(), sign(t, k, claims(nil)))
	require.NoError(t, err)
	require.Equal(t, User{Name: "priya", Roles: []string{"pm"}}, u)
	require.True(t, u.Has("pm"))
	require.False(t, u.Has("sre"))
}

func TestVerifyRejects(t *testing.T) {
	k, srv := keyServer(t)
	other, _ := rsa.GenerateKey(rand.Reader, 2048)
	v := NewOIDC(context.Background(), issuer, srv.URL, "agentready-web")
	cases := map[string]string{
		"expired":      sign(t, k, claims(map[string]any{"exp": time.Now().Add(-time.Minute).Unix()})),
		"other issuer": sign(t, k, claims(map[string]any{"iss": "http://evil/realms/x"})),
		"other client": sign(t, k, claims(map[string]any{"azp": "some-other-app"})),
		"no username":  sign(t, k, claims(map[string]any{"preferred_username": ""})),
		"wrong key":    sign(t, other, claims(nil)),
		"garbage":      "not.a.jwt",
	}
	for name, tok := range cases {
		_, err := v.Verify(context.Background(), tok)
		require.Error(t, err, name)
	}
}

func TestAdminHasEveryRole(t *testing.T) {
	require.True(t, User{Roles: []string{"platform-admin"}}.Has("sre"))
}

func TestReadOnlyIgnoresKeycloakDefaultRoles(t *testing.T) {
	kc := []string{"default-roles-agentready", "offline_access", "uma_authorization"}
	require.True(t, User{Roles: append([]string{"viewer"}, kc...)}.ReadOnly(), "a viewer with Keycloak's own roles is still read-only")
	require.True(t, User{Roles: kc}.ReadOnly(), "no working role means read-only")
	require.True(t, User{}.ReadOnly())
	require.False(t, User{Roles: append([]string{"pm"}, kc...)}.ReadOnly())
	require.False(t, User{Roles: []string{"viewer", "design-lead"}}.ReadOnly())
	require.False(t, User{Roles: []string{"platform-admin"}}.ReadOnly())
}
