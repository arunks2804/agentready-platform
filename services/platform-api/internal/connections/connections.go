// Package connections lets a platform admin add the keys the platform uses (model providers, web search, map tiles, GitHub) in the
// app. A key is write-only: it goes straight into a cluster secret that only the service that uses it mounts, and is
// never returned, logged or stored anywhere else. Keys loaded from the macOS Keychain (make secrets) still work; a key
// added in the app goes into a separate "-app" secret that the service lists last, so it wins, and removing it falls
// back to the Keychain key.
package connections

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"regexp"
	"strings"
	"time"
)

// Connection is one key the platform can use.
type Connection struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Group    string `json:"group"` // models, search, maps, code
	UsedBy   string `json:"used_by"`
	Keychain string `json:"keychain"`
	GetKey   string `json:"get_key"` // where to get one
	Free     string `json:"free"`    // what the free plan allows, in a few words
	env      string
	secret   string // the "-app" secret the key goes into
	restart  string // deployment to restart so it reads the key; empty when reloaded in place
	test     func(key string) *http.Request
}

func get(url, header, value string) func(string) *http.Request {
	return func(key string) *http.Request {
		r, _ := http.NewRequest(http.MethodGet, strings.ReplaceAll(url, "{key}", key), nil)
		if header != "" {
			r.Header.Set(header, strings.ReplaceAll(value, "{key}", key))
		}
		return r
	}
}

const (
	SecretModels = "provider-keys-app"
	SecretMaps   = "map-keys-app"
	SecretCode   = "github-app"
	SecretSearch = "search-keys-app"
)

// All lists every connection, in the order the page shows them.
func All() []Connection {
	return []Connection{
		{ID: "nvidia", Name: "NVIDIA NIM", Group: "models", UsedBy: "model-gateway", Keychain: "agentready-nvidia", env: "NVIDIA_NIM_API_KEY", secret: SecretModels, restart: "model-gateway",
			GetKey: "https://build.nvidia.com", Free: "Free credits for development", test: get("https://integrate.api.nvidia.com/v1/models", "Authorization", "Bearer {key}")},
		{ID: "groq", Name: "Groq", Group: "models", UsedBy: "model-gateway", Keychain: "agentready-groq", env: "GROQ_API_KEY", secret: SecretModels, restart: "model-gateway",
			GetKey: "https://console.groq.com/keys", Free: "Free plan with rate limits", test: get("https://api.groq.com/openai/v1/models", "Authorization", "Bearer {key}")},
		{ID: "anthropic", Name: "Anthropic", Group: "models", UsedBy: "model-gateway", Keychain: "agentready-anthropic", env: "ANTHROPIC_API_KEY", secret: SecretModels, restart: "model-gateway",
			GetKey: "https://console.anthropic.com", Free: "Paid", test: func(key string) *http.Request {
				r := get("https://api.anthropic.com/v1/models", "x-api-key", "{key}")(key)
				r.Header.Set("anthropic-version", "2023-06-01")
				return r
			}},
		{ID: "openai", Name: "OpenAI", Group: "models", UsedBy: "model-gateway", Keychain: "agentready-openai", env: "OPENAI_API_KEY", secret: SecretModels, restart: "model-gateway",
			GetKey: "https://platform.openai.com/api-keys", Free: "Paid", test: get("https://api.openai.com/v1/models", "Authorization", "Bearer {key}")},
		// Checked with the usage endpoint, so a key check spends no search credits.
		{ID: "tavily", Name: "Tavily", Group: "search", UsedBy: "web-research (MRD web search; DuckDuckGo when unset or failing)", Keychain: "agentready-tavily", env: "TAVILY_API_KEY", secret: SecretSearch, restart: "web-research",
			GetKey: "https://app.tavily.com", Free: "1,000 searches a month free, no card", test: get("https://api.tavily.com/usage", "Authorization", "Bearer {key}")},
		{ID: "maptiler", Name: "MapTiler", Group: "maps", UsedBy: "platform-api (map previews)", Keychain: "agentready-maptiler", env: "MAPTILER_API_KEY", secret: SecretMaps,
			GetKey: "https://cloud.maptiler.com/account/keys/", Free: "Free plan, limited requests a month, non-commercial", test: get("https://api.maptiler.com/maps/streets-v2/256/0/0/0.png?key={key}", "", "")},
		{ID: "stadia", Name: "Stadia Maps", Group: "maps", UsedBy: "platform-api (map previews)", Keychain: "agentready-stadia", env: "STADIA_API_KEY", secret: SecretMaps,
			GetKey: "https://client.stadiamaps.com", Free: "Free for development and non-commercial use", test: get("https://tiles.stadiamaps.com/tiles/alidade_smooth/0/0/0.png?api_key={key}", "", "")},
		{ID: "mapbox", Name: "Mapbox", Group: "maps", UsedBy: "platform-api (map previews)", Keychain: "agentready-mapbox", env: "MAPBOX_ACCESS_TOKEN", secret: SecretMaps,
			GetKey: "https://account.mapbox.com/access-tokens/", Free: "Free tier a month; check its terms for this use", test: get("https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/256/0/0/0?access_token={key}", "", "")},
		{ID: "esri", Name: "Esri ArcGIS", Group: "maps", UsedBy: "platform-api (map previews)", Keychain: "agentready-esri", env: "ESRI_API_KEY", secret: SecretMaps,
			GetKey: "https://location.arcgis.com", Free: "Free tier with a monthly allowance; sharp satellite imagery", test: get("https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/0/0/0?token={key}", "", "")},
		{ID: "thunderforest", Name: "Thunderforest", Group: "maps", UsedBy: "platform-api (map previews)", Keychain: "agentready-thunderforest", env: "THUNDERFOREST_API_KEY", secret: SecretMaps,
			GetKey: "https://manage.thunderforest.com", Free: "Free hobby plan", test: get("https://tile.thunderforest.com/atlas/0/0/0.png?apikey={key}", "", "")},
		{ID: "github", Name: "GitHub", Group: "code", UsedBy: "git-broker in pipeline-worker (code stages; sandboxes never see it)", Keychain: "agentready-github", env: "GITHUB_TOKEN", secret: SecretCode, restart: "pipeline-worker",
			GetKey: "https://github.com/settings/personal-access-tokens", Free: "Free; use a fine-grained token for the product repos only", test: get("https://api.github.com/user", "Authorization", "Bearer {key}")},
	}
}

// Find returns a connection by id.
func Find(id string) (Connection, bool) {
	for _, c := range All() {
		if c.ID == id {
			return c, true
		}
	}
	return Connection{}, false
}

// Env is the environment variable a connection's key is set as.
func (c Connection) Env() string { return c.env }

// Secret is the "-app" cluster secret the key goes into.
func (c Connection) Secret() string { return c.secret }

// Restart is the deployment that must restart to read a new key ("" when the key is reloaded in place).
func (c Connection) Restart() string { return c.restart }

var keyShape = regexp.MustCompile(`^[A-Za-z0-9._~+/=:-]{8,512}$`)

// ErrBadKey means the key can't be right: wrong shape, or the provider refused it.
var ErrBadKey = errors.New("bad key")

// CheckShape rejects keys that can't be keys (spaces, line breaks, too short or long).
func CheckShape(key string) error {
	if !keyShape.MatchString(key) {
		return fmt.Errorf("%w: a key is 8 to 512 characters with no spaces or line breaks", ErrBadKey)
	}
	return nil
}

// Result is what a test call to the provider found.
type Result struct {
	OK      bool      `json:"ok"`
	Checked bool      `json:"checked"` // false when the provider couldn't be reached
	Note    string    `json:"note"`
	At      time.Time `json:"at"`
}

// Test makes one small call to the provider with the key. A refused key returns ErrBadKey; an unreachable provider
// returns a result that wasn't checked, so the admin can still save it. The key never appears in the result.
func Test(ctx context.Context, client *http.Client, c Connection, key string) (Result, error) {
	now := time.Now().UTC()
	req := c.test(key).WithContext(ctx)
	req.Header.Set("User-Agent", "Shipyard/0.1 (key check)")
	res, err := client.Do(req)
	if err != nil {
		return Result{Note: "Couldn't reach " + c.Name + " to check the key; saved without a check.", At: now}, nil
	}
	defer func() { _ = res.Body.Close() }()
	switch {
	case res.StatusCode == http.StatusUnauthorized || res.StatusCode == http.StatusForbidden:
		return Result{}, fmt.Errorf("%w: %s refused this key", ErrBadKey, c.Name)
	case res.StatusCode >= 200 && res.StatusCode < 300:
		return Result{OK: true, Checked: true, Note: c.Name + " accepted the key.", At: now}, nil
	default:
		return Result{Checked: false, Note: fmt.Sprintf("%s answered %d; saved without a check.", c.Name, res.StatusCode), At: now}, nil
	}
}

// SetTestURL points a connection's check at a test server (tests only).
func SetTestURL(c *Connection, url string) { c.test = get(url, "", "") }
