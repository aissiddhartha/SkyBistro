
-- SkyBistro sample data
-- Assessment 3: Cloud Applications Development
--
-- Run schema.sql before this file.
-- Menu data is inserted only when the menu is empty.
--
-- Administrator and demonstration accounts are initialized
-- securely by scripts/init-db.js using environment variables.
-- No default passwords or password hashes are stored here.

INSERT INTO menu_items (name, category, price, description)
SELECT v.name, v.category, v.price, v.description
FROM (VALUES
    ('Truffle Arancini', 'Starters', 16.50,
     'Crispy risotto balls infused with truffle oil and mozzarella.'),

    ('Garlic Prawn Skewers', 'Starters', 18.00,
     'Grilled tiger prawns marinated in garlic, chilli and herbs.'),

    ('Beetroot Carpaccio', 'Starters', 15.00,
     'Thin-sliced roasted beetroot, whipped feta, candied walnuts.'),

    ('Classic Wagyu Burger', 'Mains', 26.00,
     'Wagyu patty, aged cheddar, bacon jam and a brioche bun.'),

    ('Pan-Seared Salmon', 'Mains', 32.00,
     'Fresh New Zealand salmon with asparagus and lemon-butter sauce.'),

    ('Wild Mushroom Risotto', 'Mains', 27.00,
     'Arborio rice, porcini, parmesan and thyme. Vegetarian.'),

    ('Lamb Rump', 'Mains', 38.00,
     'Canterbury lamb, minted pea puree, rosemary jus.'),

    ('Artisanal Tiramisu', 'Desserts', 14.00,
     'Espresso-soaked ladyfingers and mascarpone cream.'),

    ('Pavlova', 'Desserts', 13.50,
     'Kiwi classic with passionfruit, berries and cream.'),

    ('Craft IPA', 'Beverages', 10.00,
     'Local New Zealand India Pale Ale (500ml).'),

    ('Marlborough Sauvignon', 'Beverages', 12.00,
     'Glass of crisp Marlborough Sauvignon Blanc.'),

    ('Flat White', 'Beverages', 5.00,
     'Double-shot espresso with silky steamed milk.')

) AS v(name, category, price, description)
WHERE NOT EXISTS (SELECT 1 FROM menu_items);
