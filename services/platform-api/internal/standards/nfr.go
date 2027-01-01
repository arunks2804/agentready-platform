package standards

import (
	"fmt"
	"slices"
	"strings"
)

// NFRs are a product's non-functional requirements: how well it must work. Every run of the product starts from
// them; a run may change one with a reason. A field left out is one the product hasn't decided, so the run's
// Requirements stage proposes it as a default for the PM to confirm.
type NFRs struct {
	ResponseMsP95       *int     `json:"response_ms_p95,omitempty"`
	AnswerSeconds       *float64 `json:"answer_seconds,omitempty"`
	ConcurrentUsers     *int     `json:"concurrent_users,omitempty"`
	PeakRPS             *float64 `json:"peak_requests_per_second,omitempty"`
	UsersAtLaunch       *int     `json:"users_at_launch,omitempty"`
	UsersInAYear        *int     `json:"users_in_a_year,omitempty"`
	DataSensitivity     string   `json:"data_sensitivity,omitempty"`
	UptimePercent       *float64 `json:"uptime_percent,omitempty"`
	HostingRegions      []string `json:"hosting_regions,omitempty"`
	MonthlyCostLimitUSD *float64 `json:"monthly_cost_limit_usd,omitempty"`
	Other               []string `json:"other,omitempty"`
}

// Sensitivities are the kinds of data an app can hold, least to most sensitive.
var Sensitivities = []string{"none", "personal", "financial", "health"}

// CheckNFRs rejects numbers out of range, the same ranges the Requirements stage uses.
func CheckNFRs(n *NFRs) error {
	if n == nil {
		return nil
	}
	bad := func(msg string) error { return ErrBadRequest("NFRs: " + msg) }
	intIn := func(v *int, lo, hi int) bool { return v == nil || (*v >= lo && *v <= hi) }
	numIn := func(v *float64, lo, hi float64) bool { return v == nil || (*v >= lo && *v <= hi) }
	switch {
	case !intIn(n.ResponseMsP95, 10, 60_000):
		return bad("response time is 10 to 60,000 ms")
	case !numIn(n.AnswerSeconds, 0.1, 120):
		return bad("answer time is 0.1 to 120 seconds")
	case !intIn(n.ConcurrentUsers, 0, 100_000_000):
		return bad("people at once is 0 to 100,000,000")
	case !numIn(n.PeakRPS, 0, 10_000_000):
		return bad("peak load is 0 to 10,000,000 requests a second")
	case !intIn(n.UsersAtLaunch, 0, 1_000_000_000), !intIn(n.UsersInAYear, 0, 1_000_000_000):
		return bad("users are 0 to 1,000,000,000")
	case n.UsersAtLaunch != nil && n.UsersInAYear != nil && *n.UsersInAYear < *n.UsersAtLaunch:
		return bad("users in a year can't be fewer than at launch")
	case n.DataSensitivity != "" && !slices.Contains(Sensitivities, n.DataSensitivity):
		return bad(fmt.Sprintf("data sensitivity is one of %s", strings.Join(Sensitivities, ", ")))
	case !numIn(n.UptimePercent, 90, 99.999):
		return bad("uptime is 90 to 99.999%")
	case !numIn(n.MonthlyCostLimitUSD, 0, 10_000_000):
		return bad("the monthly cost limit is 0 to 10,000,000 USD")
	case len(n.HostingRegions) > 6 || len(n.Other) > 5:
		return bad("up to 6 hosting regions and 5 other requirements")
	}
	for _, r := range n.HostingRegions {
		if l := len([]rune(strings.TrimSpace(r))); l < 2 || l > 40 {
			return bad("a hosting region is 2 to 40 characters")
		}
	}
	for _, o := range n.Other {
		if l := len([]rune(strings.TrimSpace(o))); l < 5 || l > 200 {
			return bad("another requirement is 5 to 200 characters")
		}
	}
	return nil
}
