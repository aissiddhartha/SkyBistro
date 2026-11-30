-- SkyBistro sample data. Safe to run more than once: nothing is inserted twice.
-- Run with:  psql "$DATABASE_URL" -f db/seed.sql   (or `npm run db:init`, which runs schema.sql and then this file)

-- Accounts (passwords are stored as bcrypt hashes, never as plain text):
--   staff    admin / Admin@12345
--   customer demo  / Demo@12345
-- Change these after the first login, or set ADMIN_PASSWORD / DEMO_PASSWORD before running `npm run db:init`.
INSERT INTO users (username, password_hash, name, role)
SELECT 'admin', '$2a$10$3wZX63pV/BPVFzDpdNKul.fthABq48sUlwRtwEoPZqpMA7kw/X7Qq', 'Restaurant Staff', 'admin'
WHERE NOT EXISTS (SELECT 1 FROM users WHERE LOWER(username) = 'admin');

INSERT INTO users (username, password_hash, name, role)
SELECT 'demo', '$2a$10$pNpW507VnSQSUHvRmlg7ouZYuO3v9v.dwduiO3uV5WP3KEZwjWl9y', 'Demo Customer', 'customer'
WHERE NOT EXISTS (SELECT 1 FROM users WHERE LOWER(username) = 'demo');

-- Menu items (only inserted when the menu is empty).
INSERT INTO menu_items (name, category, price, description)
SELECT v.name, v.category, v.price, v.description
FROM (VALUES
    ('Truffle Arancini',      'Starters',  16.50, 'Crispy risotto balls infused with truffle oil and mozzarella.'),
    ('Garlic Prawn Skewers',  'Starters',  18.00, 'Grilled tiger prawns marinated in garlic, chilli and herbs.'),
    ('Beetroot Carpaccio',    'Starters',  15.00, 'Thin-sliced roasted beetroot, whipped feta, candied walnuts.'),
    ('Classic Wagyu Burger',  'Mains',     26.00, 'Wagyu patty, aged cheddar, bacon jam and a brioche bun.'),
    ('Pan-Seared Salmon',     'Mains',     32.00, 'Fresh New Zealand salmon with asparagus and lemon-butter sauce.'),
    ('Wild Mushroom Risotto', 'Mains',     27.00, 'Arborio rice, porcini, parmesan and thyme. Vegetarian.'),
    ('Lamb Rump',             'Mains',     38.00, 'Canterbury lamb, minted pea puree, rosemary jus.'),
    ('Artisanal Tiramisu',    'Desserts',  14.00, 'Espresso-soaked ladyfingers and mascarpone cream.'),
    ('Pavlova',               'Desserts',  13.50, 'Kiwi classic with passionfruit, berries and cream.'),
    ('Craft IPA',             'Beverages', 10.00, 'Local New Zealand India Pale Ale (500ml).'),
    ('Marlborough Sauvignon', 'Beverages', 12.00, 'Glass of crisp Marlborough Sauvignon Blanc.'),
    ('Flat White',            'Beverages',  5.00, 'Double-shot espresso with silky steamed milk.')
) AS v(name, category, price, description)
WHERE NOT EXISTS (SELECT 1 FROM menu_items);