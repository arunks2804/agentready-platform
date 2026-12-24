// Domain packs: ready-made, editable starting points for a business domain. Each pack adds to some component groups
// (tables, forms, status badges, charts, domain components, rules and words); basic elements like buttons never change.
// Regulatory rules are common practice, not legal advice: the company's compliance team confirms them.
import type { DomainPack } from "../api/standards";

export const DOMAIN_PACKS: DomainPack[] = [
  {
    id: "payments",
    name: "Payments and fintech",
    icon: "CreditCard",
    summary: "Money, cards, payouts and disputes.",
    tables: [
      { id: "money", name: "Money", align: "right", format: "Always with its currency; refunds and fees with a minus sign.", samples: ["€1,240.00", "−€12.50", "€89.99"] },
      { id: "card", name: "Card", align: "left", format: "Brand and last 4 digits only, never the full number.", samples: ["Visa •••• 4242", "Mastercard •••• 5100", "Amex •••• 0005"] },
      { id: "iban", name: "IBAN", align: "left", format: "Country and last 4 shown, the middle masked.", samples: ["DE89 •••• •••• 3000", "NL91 •••• •••• 4300", "FR76 •••• •••• 0189"] },
      { id: "payment_id", name: "Payment ID", align: "left", format: "Monospace, copyable.", samples: ["pay_8f2k91", "pay_3m0x7a", "pay_q7c2de"], mono: true },
    ],
    forms: [
      { id: "amount", label: "Amount", kind: "money", placeholder: "0.00", hint: "In euros. Up to €10,000 per payment." },
      { id: "iban", label: "IBAN", kind: "text", placeholder: "DE89 3704 0044 0532 0130 00", hint: "We check the country format and checksum as you type." },
      { id: "card", label: "Card number", kind: "secure", placeholder: "Collected by the payment provider", hint: "Entered in the provider's secure field. We never see or store it." },
    ],
    statuses: [
      { id: "paid", label: "Paid", tone: "success", meaning: "Money received." },
      { id: "pending", label: "Pending", tone: "secondary", meaning: "Waiting for the bank." },
      { id: "refunded", label: "Refunded", tone: "outline", meaning: "Money returned to the customer." },
      { id: "disputed", label: "Disputed", tone: "warning", meaning: "The customer challenged it; respond within 7 days." },
      { id: "failed", label: "Failed", tone: "destructive", meaning: "Not paid; the reason is shown." },
    ],
    charts: [
      { id: "revenue", name: "Revenue per day", unit: "€", labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], values: [4200, 5100, 4800, 6100, 7300, 3900, 3100] },
      { id: "success", name: "Payment success rate", unit: "%", labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], values: [97, 98, 96, 98, 99, 97, 98] },
    ],
    components: [
      { id: "transaction_row", name: "Transaction row", purpose: "One payment in a list: who, how much, and its state.", layout: "row", data: { title: "Café Lumen", subtitle: "Visa •••• 4242 · 12 Jan, 09:41", value: "€24.80", badge: "Paid", tone: "success" } },
      { id: "payout_timeline", name: "Payout timeline", purpose: "Where a payout is, from settled to in the bank.", layout: "timeline", data: { steps: [{ label: "Payments settled", time: "Mon 12 Jan", done: true }, { label: "Payout sent", time: "Tue 13 Jan", done: true }, { label: "In your bank", time: "Expected Wed 14 Jan", done: false }] } },
      { id: "fee_breakdown", name: "Fee breakdown", purpose: "What a payout is made of, so nothing is a surprise.", layout: "summary", data: { lines: [{ label: "Payments", value: "€1,240.00" }, { label: "Refunds", value: "−€12.50" }, { label: "Fees", value: "−€18.60" }], total: { label: "Payout", value: "€1,208.90" } } },
    ],
    rules: [
      "Never show a full card number; show the brand and last 4 digits (PCI DSS).",
      "Always show the currency with an amount.",
      "Refunds and fees show a minus sign, never only a colour.",
      "A failed payment says why and what the customer can do next.",
    ],
    words: [{ say: "payout", avoid: "disbursement" }, { say: "refund", avoid: "reversal" }, { say: "customer", avoid: "payer" }],
  },
  {
    id: "retail",
    name: "Retail and e-commerce",
    icon: "ShoppingBag",
    summary: "Products, prices, stock and orders.",
    tables: [
      { id: "price", name: "Price", align: "right", format: "Including tax; a sale price shows the old price struck through.", samples: ["€49.00", "€29.40", "€120.00"] },
      { id: "discount", name: "Discount", align: "right", format: "As a percentage with a minus sign.", samples: ["−20%", "−10%", "—"] },
      { id: "sku", name: "SKU", align: "left", format: "Monospace, copyable.", samples: ["TS-BLK-M", "SN-WHT-42", "BG-TAN-01"], mono: true },
      { id: "stock", name: "Stock", align: "right", format: "A number, with words when low.", samples: ["24", "3 · low", "0 · out"] },
    ],
    forms: [
      { id: "address", label: "Delivery address", kind: "text", placeholder: "Start typing your postcode", hint: "We find the address from the postcode." },
      { id: "qty", label: "Quantity", kind: "number", placeholder: "1", hint: "Up to 10 per order." },
      { id: "variant", label: "Size", kind: "select", options: ["S", "M", "L", "XL"], hint: "Not sure? Sizes run true to fit." },
    ],
    statuses: [
      { id: "in_stock", label: "In stock", tone: "success", meaning: "Ready to ship." },
      { id: "low", label: "Low stock", tone: "warning", meaning: "Fewer than 5 left." },
      { id: "out", label: "Out of stock", tone: "destructive", meaning: "Can't be ordered now." },
      { id: "shipped", label: "Shipped", tone: "secondary", meaning: "On its way." },
      { id: "returned", label: "Returned", tone: "outline", meaning: "Back with us; refund issued." },
    ],
    charts: [
      { id: "orders", name: "Orders per day", unit: "", labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], values: [120, 140, 132, 151, 190, 240, 210] },
      { id: "conversion", name: "Conversion rate", unit: "%", labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], values: [2.1, 2.4, 2.2, 2.6, 2.9, 3.4, 3.1] },
    ],
    components: [
      { id: "product_card", name: "Product card", purpose: "A product in a grid: name, price and availability.", layout: "card", data: { title: "Linen shirt", subtitle: "Sand · 4 sizes", value: "€49.00", badge: "Low stock", tone: "warning" } },
      { id: "cart_summary", name: "Cart summary", purpose: "The full price before payment, with nothing hidden.", layout: "summary", data: { lines: [{ label: "2 items", value: "€98.00" }, { label: "Delivery", value: "€4.90" }, { label: "Discount", value: "−€9.80" }], total: { label: "Total, incl. tax", value: "€93.10" } } },
      { id: "order_tracker", name: "Order tracker", purpose: "Where an order is, in steps.", layout: "timeline", data: { steps: [{ label: "Order placed", time: "Mon 12 Jan", done: true }, { label: "Shipped", time: "Tue 13 Jan", done: true }, { label: "Delivered", time: "Expected Thu 15 Jan", done: false }] } },
    ],
    rules: [
      "Show the full price, including tax and delivery, before payment.",
      "Say stock warnings in words (\"Only 3 left\"), not only with colour.",
      "Never pre-tick add-ons or extras.",
    ],
    words: [{ say: "order", avoid: "transaction" }, { say: "delivery", avoid: "fulfilment" }, { say: "basket", avoid: "cart object" }],
  },
  {
    id: "healthcare",
    name: "Healthcare",
    icon: "HeartPulse",
    summary: "Patients, appointments and medication.",
    tables: [
      { id: "patient_id", name: "Patient ID", align: "left", format: "Monospace, grouped for reading aloud.", samples: ["MRN 004 512", "MRN 019 883", "MRN 120 004"], mono: true },
      { id: "dob", name: "Date of birth", align: "left", format: "Day, month name and year, with age.", samples: ["12 Mar 1958 (68)", "3 Jul 1990 (36)", "28 Nov 2014 (12)"] },
      { id: "dose", name: "Dose", align: "left", format: "Always with units and how often.", samples: ["500 mg · twice a day", "10 ml · at night", "1 tablet · daily"] },
      { id: "appointment", name: "Appointment", align: "left", format: "Day, date and time.", samples: ["Tue 14 Jan, 09:30", "Wed 15 Jan, 14:10", "Fri 17 Jan, 11:00"] },
    ],
    forms: [
      { id: "dob", label: "Date of birth", kind: "text", placeholder: "DD / MM / YYYY", hint: "For example 12 03 1958." },
      { id: "patient_no", label: "Patient number", kind: "text", placeholder: "10 digits", hint: "On the patient's letter or card." },
      { id: "allergies", label: "Allergies", kind: "text", placeholder: "Type and press Enter, or \"None known\"", hint: "Ask the patient; don't leave it empty." },
    ],
    statuses: [
      { id: "booked", label: "Booked", tone: "secondary", meaning: "Appointment confirmed." },
      { id: "checked_in", label: "Checked in", tone: "default", meaning: "Patient has arrived." },
      { id: "seen", label: "Seen", tone: "success", meaning: "Appointment done." },
      { id: "cancelled", label: "Cancelled", tone: "outline", meaning: "Won't happen; slot released." },
      { id: "urgent", label: "Urgent", tone: "destructive", meaning: "Needs attention today." },
    ],
    charts: [
      { id: "appointments", name: "Appointments per day", unit: "", labels: ["Mon", "Tue", "Wed", "Thu", "Fri"], values: [84, 92, 77, 88, 95] },
      { id: "wait", name: "Average wait", unit: "min", labels: ["Mon", "Tue", "Wed", "Thu", "Fri"], values: [18, 22, 15, 19, 26] },
    ],
    components: [
      { id: "patient_header", name: "Patient header", purpose: "Who the patient is, with two identifiers, on every patient screen.", layout: "header", data: { initials: "MR", name: "Maria Rossi", facts: [{ label: "Born", value: "12 Mar 1958 (68)" }, { label: "Patient ID", value: "MRN 004 512" }, { label: "Allergies", value: "Penicillin" }] } },
      { id: "medication_list", name: "Medication list", purpose: "Current medicines with doses and units.", layout: "summary", data: { lines: [{ label: "Metformin", value: "500 mg · twice a day" }, { label: "Atorvastatin", value: "20 mg · at night" }, { label: "Ramipril", value: "5 mg · daily" }] } },
      { id: "visit_timeline", name: "Visit timeline", purpose: "The steps of today's visit.", layout: "timeline", data: { steps: [{ label: "Checked in", time: "09:22", done: true }, { label: "Triage", time: "09:31", done: true }, { label: "Seen by doctor", time: "Waiting", done: false }] } },
    ],
    rules: [
      "Show only the patient data a screen needs (GDPR, HIPAA).",
      "Doses always show units and how often.",
      "Confirm the patient with two identifiers (name and date of birth or ID) before any action.",
      "Never show urgency by colour alone: use a word and an icon too.",
    ],
    words: [{ say: "patient", avoid: "user" }, { say: "appointment", avoid: "slot" }, { say: "medicine", avoid: "drug" }],
  },
  {
    id: "energy",
    name: "Energy and utilities",
    icon: "Zap",
    summary: "Usage, tariffs, meters, bills and outages.",
    tables: [
      { id: "usage", name: "Usage", align: "right", format: "Always with units (kWh) and the period.", samples: ["1,284 kWh", "312 kWh", "18.6 kWh"] },
      { id: "cost", name: "Cost", align: "right", format: "With currency, including tax.", samples: ["€214.30", "€52.10", "€3.11"] },
      { id: "tariff", name: "Tariff", align: "left", format: "Name and term.", samples: ["Green Fixed · 12 months", "Flex · variable", "EV Night · 24 months"] },
      { id: "meter", name: "Meter ID", align: "left", format: "Monospace, grouped.", samples: ["MPAN 12 3456 7890", "MPAN 19 8820 1144", "MPRN 7302 1101"], mono: true },
    ],
    forms: [
      { id: "reading", label: "Meter reading", kind: "number", placeholder: "e.g. 18342", hint: "Last reading: 18,120 on 1 Dec. Numbers only." },
      { id: "move_in", label: "Move-in date", kind: "text", placeholder: "DD / MM / YYYY", hint: "We'll start your supply from this date." },
      { id: "tariff", label: "Tariff", kind: "select", options: ["Green Fixed · 12 months", "Flex · variable", "EV Night · 24 months"], hint: "You can switch free of charge in the first 14 days." },
    ],
    statuses: [
      { id: "supplied", label: "Supplied", tone: "success", meaning: "Power on." },
      { id: "estimated", label: "Estimated reading", tone: "warning", meaning: "Not an actual reading; send one to be accurate." },
      { id: "outage", label: "Outage", tone: "destructive", meaning: "Power off in this area." },
      { id: "restored", label: "Restored", tone: "secondary", meaning: "Power back on." },
    ],
    charts: [
      { id: "usage", name: "Usage per day", unit: "kWh", labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], values: [9.2, 8.7, 10.1, 9.8, 8.9, 12.4, 13.0] },
      { id: "cost", name: "Cost per month", unit: "€", labels: ["Aug", "Sep", "Oct", "Nov", "Dec", "Jan"], values: [61, 66, 78, 95, 121, 128] },
    ],
    components: [
      { id: "usage_meter", name: "Usage meter", purpose: "This month's usage against a typical month.", layout: "meter", data: { label: "January so far", value: 312, max: 420, unit: "kWh" } },
      { id: "bill_breakdown", name: "Bill breakdown", purpose: "What a bill is made of, for one period.", layout: "summary", data: { lines: [{ label: "Electricity, 312 kWh", value: "€87.40" }, { label: "Standing charge, 31 days", value: "€14.26" }, { label: "Tax", value: "€5.08" }], total: { label: "Bill, 1–31 Jan", value: "€106.74" } } },
      { id: "outage_timeline", name: "Outage timeline", purpose: "What happened and when the next update comes.", layout: "timeline", data: { steps: [{ label: "Outage reported", time: "08:12", done: true }, { label: "Engineers on site", time: "09:05", done: true }, { label: "Power back (estimate)", time: "Next update 11:00", done: false }] } },
    ],
    rules: [
      "Always show units (kWh) and the period a number covers.",
      "Say whether a reading is actual or estimated.",
      "Outages show the time of the next update, in the customer's time zone.",
    ],
    words: [{ say: "usage", avoid: "consumption" }, { say: "bill", avoid: "statement of account" }, { say: "power cut", avoid: "supply interruption" }],
  },
  {
    id: "logistics",
    name: "Logistics and delivery",
    icon: "Truck",
    summary: "Parcels, tracking, routes and delivery windows.",
    tables: [
      { id: "tracking", name: "Tracking ID", align: "left", format: "Monospace, copyable.", samples: ["NX 4821 9930 12", "NX 0012 7731 08", "NX 9902 1184 55"], mono: true },
      { id: "eta", name: "Delivery window", align: "left", format: "A window, never a single time, in local time.", samples: ["Today, 14:00–16:00", "Tomorrow, 09:00–12:00", "Thu, 13:00–17:00"] },
      { id: "weight", name: "Weight", align: "right", format: "With units.", samples: ["12.4 kg", "0.8 kg", "31.0 kg"] },
      { id: "destination", name: "Destination", align: "left", format: "City and postcode.", samples: ["Berlin 10115", "Lyon 69002", "Utrecht 3511"] },
    ],
    forms: [
      { id: "address", label: "Delivery address", kind: "text", placeholder: "Street and number", hint: "We check the address exists before booking." },
      { id: "size", label: "Parcel size (cm)", kind: "text", placeholder: "Length × width × height", hint: "Up to 120 × 60 × 60 cm." },
      { id: "window", label: "Delivery window", kind: "select", options: ["Morning, 09:00–12:00", "Afternoon, 13:00–17:00", "Evening, 18:00–21:00"], hint: "Times are local to the recipient." },
    ],
    statuses: [
      { id: "in_transit", label: "In transit", tone: "secondary", meaning: "Moving between hubs." },
      { id: "out", label: "Out for delivery", tone: "default", meaning: "On the van today." },
      { id: "delivered", label: "Delivered", tone: "success", meaning: "Handed over." },
      { id: "delayed", label: "Delayed", tone: "warning", meaning: "Later than promised; new window shown." },
      { id: "exception", label: "Exception", tone: "destructive", meaning: "Needs action; the next step is shown." },
    ],
    charts: [
      { id: "shipments", name: "Shipments per day", unit: "", labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], values: [820, 910, 870, 960, 1120, 540] },
      { id: "on_time", name: "On-time rate", unit: "%", labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], values: [94, 96, 93, 95, 91, 97] },
    ],
    components: [
      { id: "shipment_timeline", name: "Shipment timeline", purpose: "Every scan, newest first.", layout: "timeline", data: { steps: [{ label: "Collected", time: "Mon 08:10, Hamburg", done: true }, { label: "At hub", time: "Mon 19:40, Hanover", done: true }, { label: "Out for delivery", time: "Today, 14:00–16:00", done: false }] } },
      { id: "parcel_card", name: "Parcel card", purpose: "One parcel: where it's going and when.", layout: "card", data: { title: "NX 4821 9930 12", subtitle: "Berlin 10115 · 12.4 kg", value: "Today, 14:00–16:00", badge: "Out for delivery", tone: "default" } },
      { id: "route_stop", name: "Route stop", purpose: "One stop on a driver's route.", layout: "row", data: { title: "Stop 7 · Café Lumen", subtitle: "Torstraße 12 · 2 parcels", value: "14:20", badge: "Delayed", tone: "warning" } },
    ],
    rules: [
      "Show times in the recipient's local time zone.",
      "Always give a delivery window, not a single time.",
      "An exception says what happens next and what the person can do.",
    ],
    words: [{ say: "parcel", avoid: "consignment" }, { say: "delivery window", avoid: "ETA slot" }, { say: "recipient", avoid: "consignee" }],
  },
  {
    id: "saas",
    name: "B2B SaaS and admin",
    icon: "LayoutDashboard",
    summary: "Accounts, plans, seats, usage and audit.",
    tables: [
      { id: "plan", name: "Plan", align: "left", format: "Plan name and billing period.", samples: ["Team · monthly", "Business · yearly", "Free"] },
      { id: "seats", name: "Seats", align: "right", format: "Used of total.", samples: ["12 of 20", "48 of 50", "3 of 5"] },
      { id: "usage", name: "Usage", align: "right", format: "Percentage of the plan's limit.", samples: ["62%", "96%", "8%"] },
      { id: "last_active", name: "Last active", align: "left", format: "Relative time, exact time on hover.", samples: ["2 min ago", "Yesterday", "3 weeks ago"] },
    ],
    forms: [
      { id: "invite", label: "Invite teammates", kind: "text", placeholder: "name@company.com, another@company.com", hint: "Separate emails with commas. They get an email to join." },
      { id: "role", label: "Role", kind: "select", options: ["Admin", "Member", "Viewer"], hint: "Admins can change billing and remove people." },
      { id: "billing_email", label: "Billing email", kind: "text", placeholder: "finance@company.com", hint: "Invoices go here." },
    ],
    statuses: [
      { id: "active", label: "Active", tone: "success", meaning: "Paying and in use." },
      { id: "trial", label: "Trial", tone: "secondary", meaning: "Free until the trial ends." },
      { id: "past_due", label: "Past due", tone: "warning", meaning: "Payment failed; access continues for 7 days." },
      { id: "suspended", label: "Suspended", tone: "destructive", meaning: "No access until payment." },
    ],
    charts: [
      { id: "active_users", name: "Active users per day", unit: "", labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], values: [412, 455, 438, 470, 461, 120, 98] },
      { id: "api", name: "API calls", unit: "k", labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], values: [82, 91, 88, 97, 103, 41, 37] },
    ],
    components: [
      { id: "usage_meter", name: "Usage meter", purpose: "How much of the plan is used, before it runs out.", layout: "meter", data: { label: "API calls this month", value: 820, max: 1000, unit: "k" } },
      { id: "plan_card", name: "Plan card", purpose: "One plan, its price and what's included.", layout: "card", data: { title: "Business", subtitle: "50 seats · SSO · audit log", value: "€24 / seat / month", badge: "Current plan", tone: "secondary" } },
      { id: "audit_row", name: "Audit log row", purpose: "Who changed what, and when.", layout: "row", data: { title: "Priya changed the billing email", subtitle: "finance@nova.eu → billing@nova.eu", value: "2 min ago", badge: "Billing", tone: "outline" } },
    ],
    rules: [
      "Destructive actions (delete a workspace, remove a person) need a typed confirmation.",
      "Show who changed what and when, for every admin change.",
      "Never charge by surprise: show the new price before an upgrade or extra seats.",
    ],
    words: [{ say: "workspace", avoid: "tenant" }, { say: "teammate", avoid: "end user" }, { say: "plan", avoid: "SKU" }],
  },
  {
    id: "fleet",
    name: "Fleet and mobility",
    icon: "Car",
    summary: "Vehicles and UTVs on a site or road: trips, routes, battery, geofences and drivers.",
    tables: [
      { id: "vehicle", name: "Vehicle", align: "left", format: "Fleet number, then the type.", samples: ["UTV 07 · Electric", "UTV 21 · Diesel", "Van 3 · Electric"] },
      { id: "battery", name: "Battery", align: "right", format: "Percent and range left, never colour alone.", samples: ["82% · 41 km", "18% · 9 km", "64% · 32 km"] },
      { id: "speed", name: "Speed", align: "right", format: "With units; the site limit beside it when over.", samples: ["12 km/h", "24 km/h (limit 15)", "0 km/h"] },
      { id: "last_seen", name: "Last seen", align: "left", format: "How long ago, and where.", samples: ["3 s ago · North Yard", "2 min ago · Charging", "1 h ago · Depot"] },
    ],
    forms: [
      { id: "zone", label: "Zone name", kind: "text", placeholder: "e.g. Loading bay", hint: "Draw the zone on the map, then name it." },
      { id: "limit", label: "Speed limit in the zone (km/h)", kind: "number", placeholder: "15", hint: "Drivers get an alert above this." },
      { id: "rule", label: "When a vehicle enters", kind: "select", options: ["Alert the supervisor", "Alert the driver", "Log only"], hint: "You can change this later." },
    ],
    statuses: [
      { id: "moving", label: "Moving", tone: "default", meaning: "Driving now." },
      { id: "idle", label: "Idle", tone: "secondary", meaning: "Stopped with the engine on." },
      { id: "charging", label: "Charging", tone: "secondary", meaning: "At a charger." },
      { id: "low_battery", label: "Low battery", tone: "warning", meaning: "Under 20%; send it to charge." },
      { id: "offline", label: "Offline", tone: "destructive", meaning: "No position for over 5 minutes." },
    ],
    charts: [
      { id: "distance", name: "Distance per day", unit: "km", labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], values: [412, 455, 398, 471, 502, 210] },
      { id: "utilisation", name: "Fleet utilisation", unit: "%", labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], values: [71, 76, 69, 80, 84, 42] },
    ],
    components: [
      { id: "vehicle_row", name: "Vehicle row", purpose: "One vehicle: where it is and what it's doing.", layout: "row", data: { title: "UTV 07", subtitle: "North Yard · driver Sam K.", value: "82%", badge: "Moving", tone: "default" } },
      { id: "trip_timeline", name: "Trip timeline", purpose: "A trip's stops, in order.", layout: "timeline", data: { steps: [{ label: "Left Depot", time: "08:02", done: true }, { label: "Loading bay", time: "08:14 · 6 min stop", done: true }, { label: "Back at Depot", time: "Expected 08:40", done: false }] } },
      { id: "battery_meter", name: "Battery meter", purpose: "Charge left and how far it goes.", layout: "meter", data: { label: "UTV 21 battery", value: 18, max: 100, unit: "%" } },
      { id: "vehicle_card", name: "Vehicle card", purpose: "One vehicle at a glance.", layout: "card", data: { title: "UTV 21", subtitle: "Stores · 2 min ago", value: "18% · 9 km", badge: "Low battery", tone: "warning" } },
    ],
    rules: [
      "Every position shows how old it is; a position over 5 minutes old says Offline.",
      "Speed and distance always have units, in the site's system (km or miles).",
      "A vehicle's colour on the map follows the vehicle, not its rank, and keeps its label.",
      "A geofence alert says which vehicle, which zone, and what to do.",
    ],
    words: [{ say: "vehicle", avoid: "asset" }, { say: "trip", avoid: "journey session" }, { say: "zone", avoid: "polygon" }],
  },
  {
    id: "buildings",
    name: "Smart buildings and venues",
    icon: "Building2",
    summary: "Floors, rooms, occupancy, people flow, desks and building systems.",
    tables: [
      { id: "space", name: "Space", align: "left", format: "Floor, then the room name.", samples: ["L3 · Meeting B", "L1 · Lobby", "L2 · Lab"] },
      { id: "occupancy", name: "Occupancy", align: "right", format: "People and capacity; percent beside it.", samples: ["18 of 24 · 75%", "4 of 10 · 40%", "62 of 60 · 103%"] },
      { id: "temp", name: "Temperature", align: "right", format: "One decimal with the unit.", samples: ["21.4 °C", "23.9 °C", "19.8 °C"] },
      { id: "co2", name: "CO₂", align: "right", format: "ppm, with the state word.", samples: ["620 ppm · Good", "1,120 ppm · High", "840 ppm · Fair"] },
    ],
    forms: [
      { id: "room", label: "Room", kind: "select", options: ["L3 · Meeting A", "L3 · Meeting B", "L2 · Lab"], hint: "Only rooms you can book are shown." },
      { id: "people", label: "Number of people", kind: "number", placeholder: "e.g. 6", hint: "We suggest a room that fits." },
      { id: "issue", label: "What's wrong?", kind: "text", placeholder: "e.g. Too warm in Meeting B", hint: "Facilities see it straight away." },
    ],
    statuses: [
      { id: "free", label: "Free", tone: "success", meaning: "Nobody in it, nothing booked." },
      { id: "busy", label: "In use", tone: "secondary", meaning: "People in it or booked now." },
      { id: "crowded", label: "Over capacity", tone: "warning", meaning: "More people than it's meant for." },
      { id: "fault", label: "Fault", tone: "destructive", meaning: "A building system needs attention." },
    ],
    charts: [
      { id: "people", name: "People in the building", unit: "", labels: ["08", "10", "12", "14", "16", "18"], values: [120, 410, 520, 480, 350, 90] },
      { id: "desks", name: "Desk use", unit: "%", labels: ["Mon", "Tue", "Wed", "Thu", "Fri"], values: [58, 81, 84, 77, 39] },
    ],
    components: [
      { id: "room_row", name: "Room row", purpose: "One room: who's in it and how it feels.", layout: "row", data: { title: "L3 · Meeting B", subtitle: "21.4 °C · 620 ppm", value: "18 of 24", badge: "In use", tone: "secondary" } },
      { id: "occupancy_meter", name: "Occupancy meter", purpose: "People against capacity for a space.", layout: "meter", data: { label: "Level 3", value: 142, max: 180, unit: "people" } },
      { id: "space_header", name: "Space header", purpose: "A floor or room with its key facts.", layout: "header", data: { name: "Level 3", facts: [{ label: "Rooms", value: "14" }, { label: "People", value: "142" }, { label: "Temperature", value: "21.6 °C" }] } },
      { id: "visit_timeline", name: "Visit timeline", purpose: "A visitor's way through the building.", layout: "timeline", data: { steps: [{ label: "Checked in at reception", time: "09:02", done: true }, { label: "Escorted to L3", time: "09:06", done: true }, { label: "Checked out", time: "Not yet", done: false }] } },
    ],
    rules: [
      "Show people as counts and flows, never as identifiable individuals.",
      "Floor plans always have a text or table version for screen readers.",
      "Occupancy shows people and capacity, not just a colour.",
      "Readings show their unit, their state in words, and when they were taken.",
    ],
    words: [{ say: "people", avoid: "occupants" }, { say: "room", avoid: "asset space" }, { say: "too warm", avoid: "thermal deviation" }],
  },
  {
    id: "environment",
    name: "Environmental monitoring",
    icon: "Leaf",
    summary: "Sensors and readings for air, water, noise and weather, with thresholds and alerts.",
    tables: [
      { id: "sensor", name: "Sensor", align: "left", format: "Sensor ID and where it is.", samples: ["S-4 · North fence", "S-11 · River inlet", "S-2 · Roof"], mono: true },
      { id: "reading", name: "Reading", align: "right", format: "Value with unit, then the state word.", samples: ["38 µg/m³ · Moderate", "7.2 pH · Normal", "71 dB · High"] },
      { id: "limit", name: "Limit", align: "right", format: "The threshold that applies here.", samples: ["50 µg/m³", "6.5–8.5 pH", "65 dB (day)"] },
      { id: "taken", name: "Taken", align: "left", format: "Local time; minutes ago when recent.", samples: ["4 min ago", "Today 09:10", "Yesterday 22:40"] },
    ],
    forms: [
      { id: "threshold", label: "Alert above", kind: "number", placeholder: "e.g. 50", hint: "In the sensor's unit. Uses the legal limit if empty." },
      { id: "period", label: "Average over", kind: "select", options: ["15 minutes", "1 hour", "24 hours"], hint: "Limits are often set for an average, not a single reading." },
      { id: "notes", label: "Field note", kind: "text", placeholder: "What you saw on site", hint: "Saved with the reading." },
    ],
    statuses: [
      { id: "normal", label: "Normal", tone: "success", meaning: "Within the limit." },
      { id: "moderate", label: "Moderate", tone: "secondary", meaning: "Near the limit; keep watching." },
      { id: "exceeded", label: "Limit exceeded", tone: "destructive", meaning: "Above the limit; the response plan applies." },
      { id: "no_data", label: "No data", tone: "warning", meaning: "The sensor hasn't reported." },
    ],
    charts: [
      { id: "pm25", name: "PM2.5 per hour", unit: "µg/m³", labels: ["06", "09", "12", "15", "18", "21"], values: [18, 34, 41, 38, 52, 29] },
      { id: "noise", name: "Noise per day", unit: "dB", labels: ["Mon", "Tue", "Wed", "Thu", "Fri"], values: [61, 63, 66, 71, 62] },
    ],
    components: [
      { id: "reading_row", name: "Reading row", purpose: "One sensor's latest reading against its limit.", layout: "row", data: { title: "S-4 · North fence", subtitle: "PM2.5 · 1 h average", value: "38 µg/m³", badge: "Moderate", tone: "secondary" } },
      { id: "limit_meter", name: "Limit meter", purpose: "How close a reading is to its limit.", layout: "meter", data: { label: "PM2.5 today", value: 38, max: 50, unit: "µg/m³" } },
      { id: "incident_timeline", name: "Incident timeline", purpose: "An exceedance from alert to closed.", layout: "timeline", data: { steps: [{ label: "Limit exceeded at S-4", time: "18:00 · 52 µg/m³", done: true }, { label: "Site manager notified", time: "18:02", done: true }, { label: "Back under the limit", time: "Not yet", done: false }] } },
    ],
    rules: [
      "Every reading has its unit, its averaging period and when it was taken.",
      "Say the state in words next to the colour; never colour alone.",
      "Heat scales go light to dark for low to high, with a legend and units.",
      "Missing data shows as a gap, never as zero.",
    ],
    words: [{ say: "reading", avoid: "datapoint" }, { say: "limit", avoid: "threshold value" }, { say: "air quality", avoid: "AQ index metric" }],
  },
  {
    id: "industrial",
    name: "Industrial IoT and operations",
    icon: "Factory",
    summary: "Machines, lines and devices on a site: status, alarms, work orders and uptime.",
    tables: [
      { id: "machine", name: "Machine", align: "left", format: "Line and machine name.", samples: ["Line 2 · Press 4", "Line 1 · Conveyor", "Pump house · P-3"] },
      { id: "uptime", name: "Uptime", align: "right", format: "Percent for the shift.", samples: ["98.2%", "86.0%", "100%"] },
      { id: "output", name: "Output", align: "right", format: "Units per hour, with the target.", samples: ["412 / 450 per h", "980 / 900 per h", "0 / 300 per h"] },
      { id: "alarm", name: "Last alarm", align: "left", format: "Code, words, how long ago.", samples: ["E-21 Overheat · 4 min", "None today", "E-03 Jam · 1 h"] },
    ],
    forms: [
      { id: "work_order", label: "What needs doing?", kind: "text", placeholder: "e.g. Replace belt on Conveyor 1", hint: "Maintenance sees it in their queue." },
      { id: "priority", label: "Priority", kind: "select", options: ["Safety: now", "Stops the line: today", "Can wait: this week"], hint: "Safety issues also page the shift lead." },
      { id: "downtime", label: "Downtime (minutes)", kind: "number", placeholder: "e.g. 25", hint: "Leave empty if the line kept running." },
    ],
    statuses: [
      { id: "running", label: "Running", tone: "success", meaning: "Producing normally." },
      { id: "idle", label: "Idle", tone: "secondary", meaning: "On, not producing." },
      { id: "maintenance", label: "Maintenance", tone: "warning", meaning: "Stopped on purpose for work." },
      { id: "alarm", label: "Alarm", tone: "destructive", meaning: "Stopped by a fault; action needed." },
    ],
    charts: [
      { id: "oee", name: "OEE per shift", unit: "%", labels: ["Mon", "Tue", "Wed", "Thu", "Fri"], values: [72, 78, 69, 81, 76] },
      { id: "alarms", name: "Alarms per day", unit: "", labels: ["Mon", "Tue", "Wed", "Thu", "Fri"], values: [12, 8, 15, 6, 9] },
    ],
    components: [
      { id: "machine_row", name: "Machine row", purpose: "One machine: state, output, last alarm.", layout: "row", data: { title: "Line 2 · Press 4", subtitle: "E-21 Overheat · 4 min ago", value: "412 / 450 per h", badge: "Alarm", tone: "destructive" } },
      { id: "shift_summary", name: "Shift summary", purpose: "What a shift produced and lost.", layout: "summary", data: { lines: [{ label: "Planned", value: "3,600 units" }, { label: "Made", value: "3,312 units" }, { label: "Downtime", value: "38 min" }], total: { label: "OEE", value: "76%" } } },
      { id: "alarm_timeline", name: "Alarm timeline", purpose: "An alarm from trip to fixed.", layout: "timeline", data: { steps: [{ label: "E-21 Overheat on Press 4", time: "10:12", done: true }, { label: "Acknowledged by Lee", time: "10:14", done: true }, { label: "Fixed and restarted", time: "Not yet", done: false }] } },
      { id: "line_header", name: "Line header", purpose: "A production line with its key facts.", layout: "header", data: { name: "Line 2", facts: [{ label: "Shift", value: "Early" }, { label: "OEE", value: "76%" }, { label: "Open alarms", value: "1" }] } },
    ],
    rules: [
      "An alarm says what stopped, why, and the first thing to do.",
      "Safety alarms come first and can't be dismissed without acknowledging them.",
      "Machine state is a word and an icon, never colour alone.",
      "Live values show when they were last updated.",
    ],
    words: [{ say: "machine", avoid: "asset node" }, { say: "alarm", avoid: "event code" }, { say: "work order", avoid: "maintenance ticket entity" }],
  },
];

export const DOMAIN_AREAS = ["tables", "forms", "statuses", "charts", "components", "rules"] as const;

/** All groups on: the starting point when a domain is added. The designer unticks what they don't want. */
export const allAreas = () => ({ tables: true, forms: true, statuses: true, charts: true, components: true, rules: true });
