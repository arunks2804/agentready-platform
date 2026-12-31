"""A complete, valid MRD for receipts software, one section per key, as the section writer would return it."""

B2B = {
    "firmographics": {
        "industries": ["Retail", "Cafes"],
        "company_size": "1-20 staff",
        "revenue": "Under £2m",
        "regions": ["UK"],
        "growth_stage": "Stable",
    },
    "technographics": {
        "current_tools": ["Square", "Excel"],
        "deployment": "Cloud, tablet till",
        "tech_maturity": "Low to medium",
    },
    "roles": {"buyer": "Owner", "users": ["Owner", "Shop staff"], "influencers": ["Accountant"]},
    "buying": {
        "decision_maker": "Owner",
        "cycle": "One to two weeks",
        "budget": "£10-30 a month",
        "contract": "Monthly",
    },
}
SECTIONS = {
    "market_entry": {
        "markets": [
            {
                "market": "India",
                "localisation": "English and Hindi at launch; amounts in lakh and crore.",
                "payments": "UPI first, then cards; RuPay must work.",
                "pricing": "₹99 a month, in line with local apps.",
                "local_rules": "DPDP Act 2023: consent for personal data.",
                "devices": "Mostly Android phones on 4G; keep the app small.",
                "local_competitors": ["Cult.fit"],
                "differences_within": "Metro users pay for classes; smaller cities use free videos.",
                "sources": ["S1"],
            }
        ]
    },
    "problem": {
        "who": "Small merchants who take card payments",
        "frequency": "Every day",
        "pains": [
            {"text": "Merchants re-send receipts by hand.", "sources": ["S1", "S99"]},
            {"text": "Lost receipts cause refund disputes.", "sources": ["S2"]},
        ],
        "cost_today": {"text": "Around two hours a week of admin per shop.", "sources": ["S1"]},
    },
    "why_now": {"points": [{"text": "Customers expect digital receipts after card payments.", "sources": ["S1"]}]},
    "market_size": {
        "region_currency": "UK, GBP per year",
        "tam": {
            "value": "£600m",
            "formula": "2.5m merchants x £240",
            "assumptions": ["All card merchants"],
            "basis": "estimate",
            "sources": ["S1"],
        },
        "sam": {
            "value": "£120m",
            "formula": "500k small shops x £240",
            "assumptions": ["Under 20 staff"],
            "basis": "estimate",
            "sources": [],
        },
        "som": {
            "value": "£2.4m",
            "formula": "2% of SAM in 3 years",
            "assumptions": ["Peer apps hit 1-3%"],
            "basis": "estimate",
            "sources": [],
        },
    },
    "segments": {
        "model": "B2B",
        "why": "Merchants pay for it and their staff use it.",
        "segments": [
            {
                "name": "Independent shops",
                "kind": "B2B",
                "description": "Single-site retail shops.",
                "b2b": B2B,
                "needs": ["Send receipts automatically"],
                "pains": ["Manual re-sends"],
                "alternatives": ["Paper"],
                "size": {"text": "About 300k UK shops", "sources": ["S2"]},
                "willingness_to_pay": "£10-20 a month",
                "priority": 1,
                "priority_why": "Largest group with the clearest pain.",
                "sources": ["S2"],
            },
            {
                "name": "Cafes",
                "kind": "B2B",
                "description": "Independent cafes and coffee shops.",
                "b2b": B2B,
                "needs": ["Fast receipts at busy times"],
                "pains": ["Queues"],
                "alternatives": ["Square receipts"],
                "size": {"text": "About 25k UK cafes", "sources": []},
                "willingness_to_pay": "£10 a month",
                "priority": 2,
                "priority_why": "Smaller, but quick to adopt.",
                "sources": [],
            },
        ],
    },
    "personas": {
        "personas": [
            {
                "name": n,
                "role": r,
                "age_range": "30-45",
                "location": "Leeds",
                "segment": seg,
                "type": t,
                "goals": ["Less admin"],
                "frustrations": ["Re-sending receipts"],
                "day_in_life": "Opens the shop at eight and serves customers all day.",
                "tools": ["Square"],
                "decides_and_buys": "Tries a free month, then pays monthly.",
                "success": "No receipt complaints in a month.",
                "quote": "I just want receipts to go out on their own.",
                "sources": ["S1"],
                "assumptions": ["Age range"],
            }
            for n, r, seg, t in [
                ("Sam", "Shop owner", "Independent shops", "buyer"),
                ("Jo", "Shop assistant", "Independent shops", "user"),
                ("Ali", "Cafe owner", "Cafes", "both"),
            ]
        ]
    },
    "competitors": {
        "competitors": [
            {
                "name": "Stripe",
                "kind": "direct",
                "offering": "Email receipts for online payments.",
                "target_segment": "Online sellers",
                "pricing": "Included in fees",
                "strengths": ["Developer brand"],
                "gaps": ["No in-store ledger link"],
                "sources": ["S2"],
            },
            {
                "name": "Square",
                "kind": "direct",
                "offering": "Till with built-in digital receipts.",
                "target_segment": "Cafes",
                "pricing": "1.75% per payment",
                "strengths": ["All in one"],
                "gaps": ["Locked to Square hardware"],
                "sources": [],
            },
            {
                "name": "Paper receipts",
                "kind": "status_quo",
                "offering": "Printed receipts at the till.",
                "target_segment": "Independent shops",
                "pricing": "Paper rolls",
                "strengths": ["Familiar"],
                "gaps": ["Easily lost"],
                "sources": [],
            },
        ]
    },
    "differentiation": {
        "points": [
            {
                "text": "Works with any card terminal, not one brand.",
                "segment": "Independent shops",
                "beats": ["Square"],
                "sources": [],
            },
            {
                "text": "Links each receipt to the ledger for refunds.",
                "segment": "Cafes",
                "beats": ["Stripe"],
                "sources": [],
            },
        ]
    },
    "business_model": {
        "who_pays": "The merchant",
        "pricing_model": "Monthly subscription",
        "price_points": ["£12 a month"],
        "revenue_streams": ["Subscriptions"],
        "rationale": {"text": "Below Square's effective cost for small shops.", "sources": []},
    },
    "go_to_market": {
        "channels": [
            {
                "segment": "Independent shops",
                "channels": ["Accountant partners"],
                "first_step": "Sign two accountancy firms.",
            },
            {
                "segment": "Cafes",
                "channels": ["Coffee supplier partners"],
                "first_step": "Bundle with a bean supplier.",
            },
        ]
    },
    "regulation": {
        "relevant": True,
        "items": [
            {
                "rule": "UK GDPR",
                "region": "UK",
                "impact": "Customer emails need consent and a privacy notice.",
                "sources": ["S1"],
            }
        ],
        "not_relevant_why": "",
    },
    "risks": {
        "risks": [
            {
                "risk": f"Risk number {i} could slow adoption.",
                "likelihood": "medium",
                "impact": "medium",
                "mitigation": "Watch it monthly and adjust the plan.",
                "sources": [],
            }
            for i in range(3)
        ]
    },
    "success_measures": {
        "measures": [
            {
                "metric": f"Measure {i} of adoption",
                "target": "1,000",
                "timeframe": "12 months",
                "why": "Shows merchants keep using it.",
            }
            for i in range(3)
        ]
    },
    "open_questions": {
        "questions": [
            {"question": "Will accountants recommend it?", "how": "Interview ten accountants."},
            {"question": "Do cafes want printed backups?", "how": "Survey twenty cafes."},
        ]
    },
    "summary": {
        "text": "Small UK merchants lose hours re-sending receipts. A terminal-agnostic receipts service linked "
        "to the ledger wins against Square and Stripe for independent shops and cafes."
    },
}
