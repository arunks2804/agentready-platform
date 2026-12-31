"""A PRD that passes every section check, written from the MRD fixture (receipts for small UK merchants)."""

PRD_SECTIONS = {
    "problem": {
        "statement": "Small merchants re-send card payment receipts by hand, which costs support time and trust.",
        "who": "Independent shops and cafes in the UK taking card payments",
        "evidence": [
            {"text": "Shops answer about 40 receipt requests a week.", "sources": ["S1"]},
            {"text": "Customers without a receipt contact the shop, not the bank.", "sources": ["S2", "S99"]},
        ],
        "cost_today": "About 6 hours of staff time a week.",
        "assumptions": [],
    },
    "solution": {
        "idea": "Send every card payment's receipt automatically by email, with the shop's name and logo.",
        "value_proposition": ["No more re-sending receipts", "Customers trust the shop more"],
        "capabilities": [
            {"id": "C1", "name": "Send receipts", "description": "Email a receipt after every card payment."},
            {"id": "C2", "name": "Find receipts", "description": "Let staff find and resend any receipt."},
        ],
        "alternatives": [{"option": "Paper receipts", "why_not": "Get lost and can't be resent."}],
        "assumptions": ["Customers give an email at checkout"],
    },
    "goals": {
        "initiative": "Grow merchant retention",
        "goals": [
            {
                "goal": "Fewer receipt requests",
                "metric": "Receipt requests per shop a week",
                "baseline": "40",
                "target": "Under 5",
                "by": "60 days after launch",
            },
            {
                "goal": "Adoption",
                "metric": "Shops with receipts on",
                "baseline": "0%",
                "target": "60%",
                "by": "90 days after launch",
            },
        ],
        "assumptions": [],
    },
    "users": {
        "personas": [
            {"name": "Sam", "role": "Shop owner", "primary": True, "needs": "Receipts go out on their own"},
            {"name": "Jo", "role": "Shop assistant", "primary": False, "needs": "Resend a receipt in seconds"},
            {"name": "Ali", "role": "Cafe owner", "primary": True, "needs": "No set-up work"},
        ],
        "roles": [
            {"role": "Owner", "can": ["Turn receipts on", "Change the logo"], "cannot": []},
            {"role": "Staff", "can": ["Resend a receipt"], "cannot": ["Change settings"]},
        ],
        "assumptions": [],
    },
    "non_goals": {
        "items": [
            {"text": "Paper receipt printing", "why": "Shops already have printers."},
            {"text": "Invoices for businesses", "why": "A different need and buyer."},
        ],
        "assumptions": [],
    },
    "journey": {
        "entry_point": "A customer pays by card at the till",
        "steps": [
            {"actor": "Customer", "action": "Pays by card and gives an email", "response": "Payment is approved"},
            {"actor": "System", "action": "Builds the receipt", "response": "The receipt is emailed"},
            {"actor": "Staff", "action": "Searches for a receipt when asked", "response": "It is found and resent"},
        ],
        "outcome": "The customer has a receipt without asking",
        "edge_cases": [
            {"case": "No email given", "behaviour": "Offer a QR code to download the receipt"},
            {"case": "Email bounces", "behaviour": "Flag it to staff in the dashboard"},
        ],
        "assumptions": [],
    },
    "requirements": {
        "items": [
            {
                "id": "FR-01",
                "text": "The system shall email a receipt after every approved card payment.",
                "priority": "P1",
                "capability": "C1",
                "acceptance": ["The receipt arrives within 60 seconds"],
            },
            {
                "id": "FR-02",
                "text": "The system shall show the shop's name and logo on each receipt.",
                "priority": "P2",
                "capability": "C1",
                "acceptance": ["The logo uploaded in settings appears"],
            },
            {
                "id": "FR-03",
                "text": "The system shall let staff find a receipt by amount or date and resend it.",
                "priority": "P1",
                "capability": "C2",
                "acceptance": ["A receipt from the last 90 days is found in 2 steps"],
            },
        ],
        "assumptions": [],
    },
    "information": {
        "items": [
            {
                "name": "Customer email",
                "description": "Where the receipt goes",
                "source": "Checkout",
                "sensitive": True,
                "retention": "6 years",
            },
            {
                "name": "Receipts",
                "description": "Amount, date and items of each payment",
                "source": "Payments",
                "sensitive": False,
                "retention": "6 years",
            },
        ],
        "assumptions": [],
    },
    "nfr": {
        "items": [
            {"category": c, "requirement": r, "target": t, "not_applicable_why": w}
            for c, r, t, w in [
                ("performance", "Receipts are sent soon after payment", "Within 60 seconds for 99%", ""),
                ("availability", "Sending keeps working", "99.9% a month", ""),
                ("security", "Only shop staff see receipts", "Role checks on every request", ""),
                ("privacy", "Emails used only for receipts", "No marketing use, 6-year retention", ""),
                ("accessibility", "Receipts and dashboard work with screen readers", "WCAG 2.2 AA", ""),
                ("scale", "Busy shops", "1,000 receipts an hour per shop", ""),
                (
                    "localisation",
                    "Receipts in English; in India also Hindi, amounts in rupees",
                    "English and Hindi",
                    "",
                ),
                ("compatibility", "Works in common email apps", "Gmail, Outlook and Apple Mail", ""),
            ]
        ],
        "assumptions": [],
    },
    "integrations": {
        "items": [
            {
                "name": "Payments service",
                "kind": "internal",
                "provides": "Approved payment events",
                "status": "needs_change",
            }
        ],
        "services_touched": ["payments", "receipts"],
        "assumptions": [],
    },
    "analytics": {
        "events": [
            {
                "name": "receipt_sent",
                "when": "A receipt email is accepted",
                "properties": ["seconds"],
                "measures_goal": "Fewer receipt requests",
            },
            {
                "name": "receipts_enabled",
                "when": "A shop turns receipts on",
                "properties": [],
                "measures_goal": "Adoption",
            },
        ],
        "assumptions": [],
    },
    "compliance": {
        "relevant": True,
        "items": [
            {
                "rule": "UK GDPR",
                "requirement": "Emails are used only for receipts and kept 6 years at most",
                "requirement_ids": ["FR-01"],
            }
        ],
        "not_relevant_why": "",
        "assumptions": [],
    },
    "risks_questions": {
        "risks": [
            {
                "risk": "Receipts land in spam folders",
                "likelihood": "medium",
                "impact": "high",
                "mitigation": "Send from a verified domain and watch delivery rates",
            },
            {
                "risk": "Customers don't give an email",
                "likelihood": "medium",
                "impact": "medium",
                "mitigation": "Offer the QR code instead",
            },
        ],
        "questions": [{"question": "Should receipts include line items?", "owner": "PM", "needed_by": "Before design"}],
        "assumptions": [],
    },
    "summary": {
        "text": "Small UK merchants re-send card receipts by hand. We'll email every receipt automatically with the "
        "shop's brand, and let staff find and resend any receipt. Success is under 5 receipt requests a week per shop."
    },
}
