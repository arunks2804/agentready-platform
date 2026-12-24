INSERT INTO settings (id, enabled, brand_name, accent, languages, reply_to, footer)
VALUES (1, 0, 'Lumen Coffee', 'indigo', 'en', 'hello@lumencoffee.test', 'Lumen Coffee · 12 Canal Street, Amsterdam');

INSERT INTO payments (reference, customer_name, customer_email, amount_cents, currency, method, language, status, created_at, settled_at) VALUES
('PAY-81F2', 'Sofia Romano', 'sofia.romano@mail.test', 1850, 'EUR', 'Visa •••• 4242', 'en', 'settled', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-3 days'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-3 days', '+2 minutes')),
('PAY-81F7', 'Jonas Weber', 'jonas.weber@mail.test', 4200, 'EUR', 'Mastercard •••• 5100', 'de', 'settled', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-2 days', '-5 hours'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-2 days', '-5 hours', '+1 minutes')),
('PAY-8204', 'Amélie Laurent', 'amelie.laurent@mail.test', 975, 'EUR', 'Visa •••• 1881', 'fr', 'settled', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-2 days'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-2 days', '+3 minutes')),
('PAY-8211', 'Daniel Okafor', 'daniel.okafor@mail.test', 12600, 'EUR', 'Amex •••• 3005', 'en', 'settled', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 days', '-7 hours'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 days', '-7 hours', '+2 minutes')),
('PAY-8219', 'Mei Tanaka', NULL, 640, 'EUR', 'Apple Pay', 'en', 'settled', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 days', '-2 hours'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-1 days', '-2 hours', '+1 minutes')),
('PAY-8226', 'Lucas Martín', 'lucas.martin@mail.test', 3150, 'EUR', 'Visa •••• 7731', 'es', 'settled', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-9 hours'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-9 hours', '+2 minutes')),
('PAY-8230', 'Hanna Nilsson', 'hanna.nilsson@mail.test', 2280, 'EUR', 'Mastercard •••• 9012', 'en', 'authorised', strftime('%Y-%m-%dT%H:%M:%SZ', 'now', '-20 minutes'), NULL);
