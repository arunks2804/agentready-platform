package activities

import "testing"

func TestOnlySandboxAddressesAreUsed(t *testing.T) {
	for _, ok := range []string{"http://10.42.0.9:7070"} {
		if err := sandboxAddress(ok); err != nil {
			t.Errorf("%s: %v", ok, err)
		}
	}
	for _, bad := range []string{
		"http://postgres.data.svc:5432", "http://10.42.0.9:8080", "https://10.42.0.9:7070", "http://10.42.0.9:7070/v1",
		"http://user@10.42.0.9:7070", "http://example.com:7070", "http://10.42.0:7070", "", "file:///etc/passwd",
	} {
		if err := sandboxAddress(bad); err == nil {
			t.Errorf("%q was accepted", bad)
		}
	}
}
