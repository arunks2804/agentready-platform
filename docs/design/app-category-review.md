# App category review: components a design system should offer, on web and mobile

**Status:** for review. Nothing is built yet.
**Why:** today's catalog (49 components, 10 domain packs) is built for business and operations web apps. It lacks most
consumer patterns (photos, media, booking, feeds, chat) and most mobile patterns (bottom tabs, sheets, swipe actions).
**How:** first written from known app patterns, then **checked against 8 public design systems and pattern
libraries** (26 Dec 2026). See section 0. Only patterns: no app's design, names or look are copied.

**Principle:** everything here becomes an **option** in the design system. A design lead adds, marks *Needed
later*, or skips each one. Nothing is required.

---

## 0. What the research checked

### Sources read

| Source | What it is | What we got |
|---|---|---|
| shadcn/ui (ui.shadcn.com) | The library most of our design systems use | 66 components + 21 AI components |
| Ant Design (ant.design) | Large web design system | 70 components in 7 groups |
| IBM Carbon (carbondesignsystem.com) | Enterprise web design system | 39 components + 18 patterns |
| Atlassian (atlassian.design) | Product-team web design system | about 60 components in 11 groups |
| Shopify Polaris (shopify.dev) | Commerce admin design system | 55 components in 8 groups |
| Apple Human Interface Guidelines | iPhone, iPad, Mac | 8 component groups and **25 app patterns** (only group names: the component pages need a browser) |
| Material 3 via Flutter's catalog (docs.flutter.dev) | Android and web | about 30 components in 6 groups (part of the page summarised, not verbatim) |
| UI Patterns (ui-patterns.com) | Pattern library | about 100 interface patterns, grouped |

**Couldn't read:** Material's own site and Apple's individual component pages (they need a browser that runs
scripts). Screen libraries of real apps (such as Mobbin) need an account, so **no real app screens were reviewed**.
Section 2 (by category) is therefore checked against Apple's and UI Patterns' pattern lists, not against apps.

### What it confirmed

Most of the proposed components appear in **3 or more** sources, so they're standard:

| Proposed | Found in |
|---|---|
| Bottom sheet / drawer, app bar, bottom tab bar, navigation drawer, floating action button, segmented control | Material, Apple groups, shadcn (Drawer, Sheet), Ant (FloatButton, Segmented, Drawer), Atlassian (Drawer) |
| Image, avatar with photo, carousel, gallery | shadcn (Aspect Ratio, Carousel, Avatar), Ant (Image, Carousel), Atlassian (Image, Avatar group), Polaris (Image, Thumbnail), UI Patterns (Gallery, Slideshow, Image zoom) |
| Search with suggestions, filters, chips, slider, rating, OTP | Ant (AutoComplete, Rate, Slider), shadcn (Combobox, Input OTP, Slider), Carbon (Search, Filtering), Material (Chip, Slider), UI Patterns (Autocomplete, Search filters), Apple (Searching, Ratings and reviews) |
| Calendar, time picker, timeline, accordion, QR code, list row | Ant (Calendar, TimePicker, Timeline, Collapse, QRCode, List), shadcn (Calendar, Accordion, Item), Material (ListTile, TimePicker), Atlassian (Calendar) |
| Onboarding, settings, notifications, paywall | Apple patterns (Onboarding, Settings, Managing notifications), UI Patterns (Onboarding carousel, Paywall, Settings), Carbon (Login, Notifications) |
| Video and audio player | Apple patterns (Playing video, Playing audio); no web system ships one |
| Chat and message bubbles | shadcn (Message, Bubble, Chat), UI Patterns (Chat, Activity stream) |
| Hover card, command palette, split view | shadcn (Hover Card, Command, Resizable), Apple (Multitasking) |

### What it added (missed in the first draft)

| New | Found in | Why it matters |
|---|---|---|
| Combobox (select you can type in) | shadcn, Carbon, Ant | Long lists: countries, products |
| Toggle group / button group | shadcn, Polaris, Carbon | Bold / italic, view switches |
| Context menu (right-click / long-press) | shadcn, Apple | Power actions on rows and files |
| Menubar | shadcn | Desktop-style web apps |
| Navigation rail | Material | Tablets and small laptops: icons down the side |
| Tree view | Carbon, Ant, Atlassian | Folders, categories, org charts |
| Transfer list / multi-select | Ant, Carbon | Move items between two lists |
| Key-value list ("Descriptions") | Ant, Carbon (Structured list) | Detail pages: order details, profile facts |
| Inline edit | Atlassian, UI Patterns | Change a value where it is shown |
| Result page (success / error screen) | Ant, UI Patterns (Success state) | After pay, submit, sign-up |
| Spotlight / coachmarks / guided tour | Atlassian, Ant (Tour), UI Patterns | Show new features |
| Onboarding checklist | UI Patterns | "3 of 5 steps done" for new users |
| Avatar group | Atlassian | Who's in a team, event or chat |
| Kbd (keyboard key) and code block | shadcn, Carbon, Atlassian | Developer and power-user apps |
| Usage meter and trial countdown | UI Patterns | Plans and limits |
| Pricing table, coupon field, cart | UI Patterns (Shopping) | Selling plans and goods |
| Leaderboard, achievements, streak counter | UI Patterns, Apple (Workouts) | Learning, fitness, games |
| Social login, magic link, guest access | UI Patterns (Getting in) | Sign-in options |
| **AI pieces:** prompt input, chat, suggested prompts, sources and citations, "thinking" steps | shadcn AI elements (21), UI Patterns (AI features) | Any app with an assistant: now common in every category |
| Live activity / live view | Apple (Live-viewing apps) | Order, ride or game status on the lock screen |
| Haptics | Apple (Playing haptics) | Mobile feedback: a rule in the brand, not a component |

### What it moved out of the core

Found in **no** design system, so these become **domain suggestions** (section 2), not core components: signature
pad, swipe card stack, seat map, number pad, voice input, boarding pass, ticket card.

### Totals after the research

- **Core (section 1):** about 70 new, plus **about 25 added** by the research, less 7 moved to domains, so **about 88
  new core components**.
- Every one appears in at least 1 source; **about 60 appear in 3 or more**. Those are the safest to build first.

---

## 1. Platform components: what every app needs, by platform

Most "missing" pieces aren't about a domain at all: they're about **where the app runs**. These are used across all
18 categories.

✅ = we have it · 🆕 = proposed

### Navigation and layout

| Component | Web | Mobile | Notes |
|---|---|---|---|
| Top navigation bar | 🆕 | — | Logo, main links, search, account. Optional mega menu for big catalogs |
| Side navigation | ✅ | — | Collapsible; already in the catalog |
| Breadcrumbs | ✅ | — | |
| Footer | 🆕 | — | Links, legal, language |
| App bar (top) | — | 🆕 | Title, back, 1–2 actions; large title that shrinks on scroll |
| Bottom tab bar | — | 🆕 | 3–5 main sections; badge counts |
| Navigation drawer | 🆕 | 🆕 | Off-canvas menu |
| Split view / master-detail | 🆕 | 🆕 (tablet) | List on the left, detail on the right |
| Tabs | ✅ | ✅ | Mobile: swipeable, scrollable tabs |
| Segmented control | 🆕 | 🆕 | 2–4 views of the same thing (List / Map) |
| Steps | ✅ | ✅ | |
| Pagination | ✅ | — | Mobile uses infinite scroll instead |
| Infinite scroll / load more | 🆕 | 🆕 | |
| Command palette | 🆕 | — | Keyboard search and actions |

### Overlays and actions

| Component | Web | Mobile | Notes |
|---|---|---|---|
| Dialog | ✅ | ✅ | Mobile: full-screen dialog variant |
| Side panel (sheet) | ✅ | — | |
| Bottom sheet | — | 🆕 | Peek, half and full heights |
| Action sheet | — | 🆕 | List of actions from the bottom |
| Menu / popover / tooltip | ✅ | ✅ (no tooltip) | Mobile uses long-press instead of hover |
| Floating action button | — | 🆕 | One main action ("New post") |
| Swipe actions on list rows | — | 🆕 | Archive, delete, mark done |
| Pull to refresh | — | 🆕 | |
| Share sheet | 🆕 | 🆕 | Web share or copy link |
| Hover card | 🆕 | — | Preview on hover (profile, link) |
| Toast / snackbar | ✅ | ✅ | Mobile: bottom snackbar with Undo |

### Input

| Component | Web | Mobile | Notes |
|---|---|---|---|
| Text field, select, checkbox, radio, switch, date picker, upload | ✅ | ✅ | Mobile: native pickers, bigger targets |
| Search with suggestions | 🆕 | 🆕 | Recent searches, suggestions as you type |
| Filter panel | 🆕 (side) | 🆕 (sheet) | Same filters; side column on web, sheet on mobile |
| Chip filters / tag input | 🆕 | 🆕 | |
| Sort control | 🆕 | 🆕 | |
| Slider and range slider | 🆕 | 🆕 | Price, distance |
| Stepper / quantity | 🆕 | 🆕 | − 1 + |
| Rating input | 🆕 | 🆕 | Stars or thumbs |
| OTP / code input | 🆕 | 🆕 | One-time codes |
| Number pad / amount input | — | 🆕 | Money and PIN entry |
| Rich-text editor | ✅ (library) | 🆕 (light) | |
| Signature pad | 🆕 | 🆕 | |
| Camera / scan (QR, card, document) | — | 🆕 | Shows a placeholder in prototypes |
| Voice input | 🆕 | 🆕 | |

### Content and media

| Component | Web | Mobile | Notes |
|---|---|---|---|
| Image (ratio, corners, overlay) | 🆕 | 🆕 | |
| Avatar (with photo) | ✅ → photo option 🆕 | ✅ → 🆕 | Falls back to initials |
| Card | ✅ | ✅ | |
| Media card (photo + text) | 🆕 | 🆕 | |
| Hero banner | 🆕 | 🆕 | |
| Carousel / horizontal row | 🆕 | 🆕 | |
| Image gallery and lightbox | 🆕 | 🆕 | Zoom, swipe |
| Video player | 🆕 | 🆕 | Mobile: full-screen and picture-in-picture |
| Audio player and mini player | 🆕 | 🆕 | |
| List row (icon, title, subtitle, action) | 🆕 | 🆕 | The most common mobile building block |
| Grouped list / section headers | 🆕 | 🆕 | Sticky headers ("Today", "Yesterday") |
| Accordion | 🆕 | 🆕 | FAQs, details |
| Timeline | 🆕 | 🆕 | Order, trip, activity history |
| Calendar (month, week, day) | 🆕 | 🆕 | |
| Empty state, skeleton, progress, alert | ✅ | ✅ | |
| Banner (app-wide message) | 🆕 | 🆕 | Offline, update available |
| QR code display | 🆕 | 🆕 | Tickets, check-in |

### Data and charts

| Component | Web | Mobile | Notes |
|---|---|---|---|
| Table | ✅ | — | Mobile turns rows into cards |
| Data grid (advanced table) | ✅ (library) | — | |
| Stat card, status badge | ✅ | ✅ | |
| Line, bar, sparkline, gauge | ✅ | ✅ | |
| Donut / pie chart | 🆕 | 🆕 | |
| Progress ring | 🆕 | 🆕 | Goals and limits |
| Range bar | 🆕 | 🆕 | A value against a normal range |
| Kanban board | 🆕 | — | |
| Map family (map, markers, routes…) | ✅ | ✅ | |

### Account and lifecycle (every app has these)

| Component | Web | Mobile | Notes |
|---|---|---|---|
| Sign-in / sign-up form | 🆕 | 🆕 | Patterns only; what's on it comes from the PRD |
| Onboarding screens | 🆕 | 🆕 | Swipeable intro, permission asks |
| Permission prompt | — | 🆕 | Notifications, location, camera, explained first |
| Settings list | 🆕 | 🆕 | Grouped rows with switches |
| Notification list | 🆕 | 🆕 | |
| Plan picker / paywall | 🆕 | 🆕 | |
| Checkout and payment summary | 🆕 | 🆕 | |
| Cookie / consent banner | 🆕 | 🆕 | |

---

## 2. Category components, on web and mobile

What each category typically needs **beyond the platform components above**. Web and mobile listed separately
because the same job often looks different.

| Category | What people do most | Web | Mobile |
|---|---|---|---|
| **Shopping (retail)** | Search, filter, compare, buy, track, return | Product grid with side filters; product page with gallery and zoom; size and colour swatches; reviews with photos; mega menu; compare table | Product grid with filter sheet; swipeable gallery; sticky "Add to cart" bar; wishlist heart; order tracker |
| **Groceries and quick commerce** | Search, add fast, choose a delivery slot | Category aisles; quantity in place; slot picker; substitutions | Quick-add tiles with steppers; reorder list; slot picker sheet; live delivery tracker |
| **Food delivery and restaurants** | Browse places, customise dishes, pay, track | Restaurant list with filters; menu with category sidebar; item options dialog | Restaurant cards with photo, rating, time; sticky category tabs; item options sheet; cart bar; live order tracker with map |
| **Travel and stays** | Search by place and dates, compare, book, manage the trip | Search bar with date range and guests; results list beside a map with price pins; listing page with gallery; price breakdown | Full-screen date range picker; guest counter; map/list toggle; swipeable listing photos; itinerary timeline; boarding pass |
| **Ride-hailing and mobility (riders)** | Set pickup and drop, pick a ride, track, pay, rate | Booking form with map; trip history table | Full-screen map; place search; ride options sheet with price and time; driver card; live trip; rating after |
| **Banking and investing** | Check balance, pay, see spending, invest | Accounts overview; transaction table with filters and export; statements; holdings table with charts | Balance header; transactions grouped by day; number pad for amounts; card controls with switches; spending donut; price charts with ranges |
| **Payments (merchants)** | Take payments, refund, see payouts | ✅ today's Payments pack | Payment links; simple sales summary; refund action sheet |
| **Social and community** | Scroll a feed, post, react, comment, follow | Feed with side columns (trends, suggestions); composer with media; profile header; hover cards | Feed with stories row; double-tap reactions; comment sheet; composer with camera; profile grid |
| **Messaging** | Read and send, share media, call | Chat list beside conversation (split view); message bubbles; file previews; search in chat | Chat list with swipe actions and unread badges; bubbles; typing and read receipts; voice notes; attachment sheet |
| **Video and music streaming** | Browse, play, continue, save | Hero with artwork; category rows; player with keyboard controls; queue | Category rows; continue-watching with progress; full-screen player; mini player; downloads list |
| **News and reading** | Scan, read, save, follow topics | Headline grid with sections; article reader with side links; newsletter sign-up | Headline list with thumbnails; reader with text size; topic chips; save and share |
| **Learning and education** | Follow a course, watch lessons, practise, track | Course catalog with filters; lesson player with outline sidebar; quiz; certificate | Course cards; lesson list with ticks; video lesson; quiz cards; streaks and reminders |
| **Health for patients** | Book, see results, take medicines, message a clinician | Appointment booking calendar; results with ranges; secure messages; forms | Appointment cards; medicine reminders; results with range bars; secure chat; health summary rings |
| **Healthcare (clinicians)** | See patients, record, prescribe | ✅ today's Healthcare pack | Patient list; quick notes; scan wristband |
| **Fitness and wellness** | Find and book, check in, follow a workout, track | Class timetable grid; trainer profiles; membership plans | Day picker with classes and spots left; QR check-in; guided workout player with timer; streaks and goal rings |
| **Property and rentals** | Search, filter, view photos and map, contact | Results beside map; listing page with gallery, key facts, floor plan; enquiry form | Map with price pins; swipeable photos; saved searches; contact sheet |
| **Jobs and hiring** | Search, save, apply, track | Job list with filters and detail pane (split view); company page; multi-step apply | Job cards; one-tap apply; application status timeline |
| **Dating and matching** | Profile, browse, match, chat | Profile grid; profile page; chat | Swipe card stack; photo-first profiles with prompts; match moment; chat; report and block always one tap away |
| **Events and ticketing** | Find events, pick seats, pay, show ticket | Event list with date blocks and filters; seat map; checkout | Event cards; seat map with zoom; ticket wallet with QR; reminders |
| **Home services and bookings** | Pick a service, a time and a pro, track the visit | Service catalog; pro profiles with reviews; booking calendar | Service icon grid; pro cards with rating; slot picker; visit tracker |
| **Productivity and collaboration (B2B SaaS)** | Organise work, collaborate, admin | ✅ today's SaaS pack, plus Kanban board, command palette, calendar, comments, presence avatars | Task list with swipe actions; quick add; notifications |

---

## 3. When you choose a domain: what it suggests

**Today:** choosing a domain adds its pack's table columns, form fields, statuses, charts, 3–4 domain components and
rules, as guidance. It does **not** add any generic components to the Component list.

**Proposed:**

1. **The agent suggests components from the product brief**, using its *Apps it covers* line to know the platforms
   (for example "phone app and web dashboard" means both mobile and web components).
2. **Choosing a domain suggests its components too.** For example, Food delivery suggests Media card, Rating, Sticky
   category tabs, Bottom sheet, Quantity stepper and Live tracker (mobile), and Filter panel (web).
3. **They arrive as suggestions on the Component list, marked "Suggested for this domain".** Each one is accepted,
   marked *Needed later*, or skipped. Nothing is added to prototypes until accepted.
4. **Each suggestion says why**, for example "Rating: people pick restaurants by rating", and which platform it's
   for.
5. **The domain's other items** (columns, fields, statuses, rules) are shown as **"Suggestions for this domain (used
   only if a screen needs them)"**: never required, every item can be hidden.

## 4. Photos and media in prototypes

Prototypes run offline for safety, so photos work like maps do today:

- **Placeholders by default:** offline, neutral images (shapes, gradients, simple figures), so photo-rich apps look
  right.
- **Your own photos:** a new **Images** tab on the design system to upload photos that prototypes use.
- **Photo style in the brand:** a few rules the agent proposes (subject, light, framing, standard ratios).
- **Later, optional:** a stock-photo provider fetched by the platform with a key, like map tiles (needs a licence
  check).

## 5. Size

- **Platform components (section 1):** about 70 new, many with web and mobile variants.
- **Category suggestions (section 2):** built from those, so they're mostly domain packs, not new components.
- **Domain packs:** 15 new, 2 extended (Retail, Healthcare), 25 in all.

## 6. Suggested order of work (by how many apps each unblocks)

1. **Mobile navigation and overlays** (app bar, bottom tabs, bottom and action sheets, swipe actions, list rows) and
   **content and media** (image, media card, hero, carousel, gallery, players). Every consumer category needs these.
2. **Input and discovery** (search with suggestions, filter panel, chips, sort, sliders, steppers, rating, OTP) and
   **web layout** (top nav, footer, split view, command palette).
3. **Booking and time** (calendar, day and range pickers, slot picker, timeline) and **account and lifecycle**
   (onboarding, permissions, settings, notifications, plans, checkout).
4. **Domain suggestions** (section 3) and the 15 new packs, with the "Suggestions for this domain" wording.
5. **Photos** (placeholders, Images tab, photo style). This can run alongside step 1.

## Open questions

| Question | Who decides |
|---|---|
| Build all about 88 core components, or first the about 60 found in 3+ sources? | You |
| Do we want real app screens reviewed too? That needs an account on a screen library (for example Mobbin), which you'd set up | You |
| Should a design system pick its platforms (web, mobile, both) up front, so the list only shows what applies? | You |
| Photo placeholders, or labelled empty boxes, until photos are uploaded? | You |
| A stock-photo provider later (needs a licence and a key)? | You, later |
