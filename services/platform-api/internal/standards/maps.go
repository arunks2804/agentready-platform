package standards

import (
	"fmt"
	"regexp"
	"slices"
	"strings"

	"github.com/arunks2804/agentready-platform/services/platform-api/internal/maptiles"
)

// Limits for a design system's map sources and component list. Uploads are stored with the draft, so they're small.
const (
	MaxMapSources = 12
	MaxUpload     = 820_000 // characters: about 600 KB of file as a data: URL
	MaxUploads    = 1_600_000
	MaxComponents = 200
)

var (
	sourceID  = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{0,60}$`)
	imageData = regexp.MustCompile(`^data:image/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$`)
	stages    = []string{"later", "planned", "proposed", "approved", "built"}
	builtins  = []string{"world", "sample_site", "sample_floor"}
)

func str(m map[string]any, k string) string { s, _ := m[k].(string); return s }

// CheckMaps rejects map sources the previews can't draw safely.
func CheckMaps(maps []map[string]any) error {
	if len(maps) > MaxMapSources {
		return fmt.Errorf("up to %d map sources", MaxMapSources)
	}
	total := 0
	seen := map[string]bool{}
	for _, m := range maps {
		id := str(m, "id")
		if !sourceID.MatchString(id) || seen[id] {
			return fmt.Errorf("each map source needs its own id (lowercase letters, numbers, dashes, underscores)")
		}
		seen[id] = true
		if n := strings.TrimSpace(str(m, "name")); n == "" || len(n) > 120 {
			return fmt.Errorf("give map source %s a name of up to 120 characters", id)
		}
		if u := str(m, "use"); u != "map" && u != "floor" {
			return fmt.Errorf("map source %s must be a map or a floor plan", id)
		}
		switch str(m, "kind") {
		case "builtin":
			if !slices.Contains(builtins, str(m, "builtin")) {
				return fmt.Errorf("unknown built-in map %q", str(m, "builtin"))
			}
		case "provider":
			if !slices.ContainsFunc(maptiles.Known(), func(p maptiles.Provider) bool { return p.ID == str(m, "provider") }) {
				return fmt.Errorf("unknown map provider %q", str(m, "provider"))
			}
		case "upload":
			up, _ := m["upload"].(map[string]any)
			data := str(up, "data")
			switch str(up, "type") {
			case "image":
				if !imageData.MatchString(data) {
					return fmt.Errorf("map source %s: images must be PNG, JPEG, WebP or SVG", id)
				}
			case "geojson":
				if !strings.HasPrefix(strings.TrimSpace(data), "{") {
					return fmt.Errorf("map source %s: that isn't GeoJSON", id)
				}
			default:
				return fmt.Errorf("map source %s: upload an image or GeoJSON", id)
			}
			if len(data) > MaxUpload {
				return fmt.Errorf("map source %s is too big; the limit is about 600 KB", id)
			}
			total += len(data)
		default:
			return fmt.Errorf("map source %s: unknown kind", id)
		}
	}
	if total > MaxUploads {
		return fmt.Errorf("uploaded maps add up to more than about 1.2 MB; remove one or use smaller files")
	}
	return nil
}

// CheckComponents rejects a component list that's too long or has unknown stages.
func CheckComponents(list []map[string]any) error {
	if len(list) > MaxComponents {
		return fmt.Errorf("up to %d components", MaxComponents)
	}
	for _, c := range list {
		if s, ok := c["stage"]; ok && !slices.Contains(stages, fmt.Sprint(s)) {
			return fmt.Errorf("component %v: unknown stage %v", c["id"], s)
		}
		if strings.TrimSpace(str(c, "id")) == "" || strings.TrimSpace(str(c, "name")) == "" {
			return fmt.Errorf("every component needs an id and a name")
		}
	}
	return nil
}
