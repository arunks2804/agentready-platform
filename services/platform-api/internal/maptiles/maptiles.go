// Package maptiles fetches map tiles from a provider for the sandboxed previews, which have no network of their own.
// Keys come from the environment (loaded from the Keychain into a cluster secret), are added only to the outgoing
// request, and are never returned, logged or put in an error.
package maptiles

import (
	"container/list"
	"context"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"
)

// Provider is a tile source. URL has {z}, {x}, {y} and, if it needs one, {key}.
type Provider struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Kind        string `json:"kind"` // streets, satellite, light
	NeedsKey    bool   `json:"needs_key"`
	Ready       bool   `json:"ready"`
	Keychain    string `json:"keychain,omitempty"`
	Attribution string `json:"attribution"`
	Note        string `json:"note,omitempty"`
	url         string
	env         string
	maxZoom     int
	slow        bool // a shared community server: one request at a time
}

// Known lists every provider the platform can fetch from; which are ready depends on the keys set.
func Known() []Provider {
	return []Provider{
		{ID: "osm", Name: "OpenStreetMap", Kind: "streets", Attribution: "© OpenStreetMap contributors", url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png", maxZoom: 19, slow: true,
			Note: "Light use only, under the OpenStreetMap tile policy: fine for previews, not for a product's live traffic."},
		{ID: "maptiler-streets", Name: "MapTiler Streets", Kind: "streets", NeedsKey: true, Keychain: "agentready-maptiler", env: "MAPTILER_API_KEY", Attribution: "© MapTiler © OpenStreetMap contributors", url: "https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key={key}", maxZoom: 20},
		{ID: "maptiler-satellite", Name: "MapTiler Satellite", Kind: "satellite", NeedsKey: true, Keychain: "agentready-maptiler", env: "MAPTILER_API_KEY", Attribution: "© MapTiler © OpenStreetMap contributors", url: "https://api.maptiler.com/maps/satellite/256/{z}/{x}/{y}.jpg?key={key}", maxZoom: 20},
		{ID: "stadia-light", Name: "Stadia Alidade Smooth", Kind: "light", NeedsKey: true, Keychain: "agentready-stadia", env: "STADIA_API_KEY", Attribution: "© Stadia Maps © OpenMapTiles © OpenStreetMap contributors", url: "https://tiles.stadiamaps.com/tiles/alidade_smooth/{z}/{x}/{y}.png?api_key={key}", maxZoom: 20},
		{ID: "esri-imagery", Name: "Esri World Imagery", Kind: "satellite", NeedsKey: true, Keychain: "agentready-esri", env: "ESRI_API_KEY", Attribution: "Esri, Maxar, Earthstar Geographics, and the GIS User Community", url: "https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token={key}", maxZoom: 19,
			Note: "Sharp satellite imagery: good for industrial sites."},
		{ID: "thunderforest-atlas", Name: "Thunderforest Atlas", Kind: "streets", NeedsKey: true, Keychain: "agentready-thunderforest", env: "THUNDERFOREST_API_KEY", Attribution: "© Thunderforest © OpenStreetMap contributors", url: "https://tile.thunderforest.com/atlas/{z}/{x}/{y}.png?apikey={key}", maxZoom: 20},
		{ID: "mapbox-streets", Name: "Mapbox Streets", Kind: "streets", NeedsKey: true, Keychain: "agentready-mapbox", env: "MAPBOX_ACCESS_TOKEN", Attribution: "© Mapbox © OpenStreetMap contributors", url: "https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/256/{z}/{x}/{y}?access_token={key}", maxZoom: 20,
			Note: "Check Mapbox's terms before using its tiles through the platform."},
	}
}

var (
	ErrUnknown  = errors.New("unknown map provider")
	ErrNoKey    = errors.New("this map provider has no key set")
	ErrBadTile  = errors.New("no such tile")
	ErrUpstream = errors.New("the map provider didn't send the tile")
)

// Tile is one fetched image.
type Tile struct {
	Type string
	Data []byte
}

// Proxy fetches and caches tiles.
type Proxy struct {
	providers map[string]Provider
	keys      map[string]string
	client    *http.Client
	agent     string
	slow      chan struct{}

	keyMu sync.RWMutex

	mu    sync.Mutex
	cache map[string]*list.Element
	order *list.List
	max   int
}

type entry struct {
	key  string
	tile Tile
}

// New builds a proxy; getenv reads the provider keys (os.Getenv in production).
func New(getenv func(string) string) *Proxy {
	p := &Proxy{providers: map[string]Provider{}, keys: map[string]string{}, client: &http.Client{Timeout: 10 * time.Second},
		agent: "Shipyard/0.1 (map previews)", slow: make(chan struct{}, 1), cache: map[string]*list.Element{}, order: list.New(), max: 3000}
	for _, pr := range Known() {
		if pr.env != "" {
			if k := strings.TrimSpace(getenv(pr.env)); k != "" {
				p.keys[pr.ID] = k
			}
		}
		p.providers[pr.ID] = pr
	}
	return p
}

// List is every provider with whether it can be used now. Keys are never included.
func (p *Proxy) List() []Provider {
	out := Known()
	for i := range out {
		p.keyMu.RLock()
		_, has := p.keys[out[i].ID]
		p.keyMu.RUnlock()
		out[i].Ready = !out[i].NeedsKey || has
	}
	return out
}

// SetKey changes the key for every provider that reads env, without a restart; "" removes it. Cached tiles stay.
func (p *Proxy) SetKey(env, value string) {
	p.keyMu.Lock()
	defer p.keyMu.Unlock()
	for _, pr := range Known() {
		if pr.env != env {
			continue
		}
		if value == "" {
			delete(p.keys, pr.ID)
		} else {
			p.keys[pr.ID] = value
		}
	}
}

// Get returns one tile, from the cache or the provider.
func (p *Proxy) Get(ctx context.Context, provider string, z, x, y int) (Tile, error) {
	pr, ok := p.providers[provider]
	if !ok {
		return Tile{}, ErrUnknown
	}
	if z < 0 || z > pr.maxZoom || x < 0 || y < 0 || x >= 1<<z || y >= 1<<z {
		return Tile{}, ErrBadTile
	}
	key := ""
	if pr.NeedsKey {
		p.keyMu.RLock()
		key = p.keys[provider]
		p.keyMu.RUnlock()
		if key == "" {
			return Tile{}, ErrNoKey
		}
	}
	ck := fmt.Sprintf("%s/%d/%d/%d", provider, z, x, y)
	if t, ok := p.cached(ck); ok {
		return t, nil
	}
	if pr.slow {
		select {
		case p.slow <- struct{}{}:
			defer func() { <-p.slow }()
		case <-ctx.Done():
			return Tile{}, ctx.Err()
		}
	}
	u := strings.NewReplacer("{z}", fmt.Sprint(z), "{x}", fmt.Sprint(x), "{y}", fmt.Sprint(y), "{key}", key).Replace(pr.url)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return Tile{}, ErrUpstream
	}
	req.Header.Set("User-Agent", p.agent)
	res, err := p.client.Do(req)
	if err != nil {
		return Tile{}, ErrUpstream // the error would include the URL, and so the key
	}
	defer func() { _ = res.Body.Close() }()
	ct := strings.ToLower(strings.TrimSpace(strings.Split(res.Header.Get("Content-Type"), ";")[0]))
	if res.StatusCode != http.StatusOK || (ct != "image/png" && ct != "image/jpeg" && ct != "image/webp") {
		return Tile{}, ErrUpstream
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, 1<<20+1))
	if err != nil || len(data) > 1<<20 {
		return Tile{}, ErrUpstream
	}
	t := Tile{Type: ct, Data: data}
	p.put(ck, t)
	return t, nil
}

func (p *Proxy) cached(k string) (Tile, bool) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if el, ok := p.cache[k]; ok {
		p.order.MoveToFront(el)
		return el.Value.(*entry).tile, true
	}
	return Tile{}, false
}

func (p *Proxy) put(k string, t Tile) {
	p.mu.Lock()
	defer p.mu.Unlock()
	if _, ok := p.cache[k]; ok {
		return
	}
	p.cache[k] = p.order.PushFront(&entry{key: k, tile: t})
	for p.order.Len() > p.max {
		last := p.order.Back()
		p.order.Remove(last)
		delete(p.cache, last.Value.(*entry).key)
	}
}

// SetUpstream points every provider at a test server (tests only).
func (p *Proxy) SetUpstream(base string, client *http.Client) {
	for id, pr := range p.providers {
		pr.url = base + "/" + id + "/{z}/{x}/{y}?k={key}"
		p.providers[id] = pr
	}
	p.client = client
}
