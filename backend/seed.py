from datetime import datetime, timedelta
from enum import Enum
import random
from constants import WEAPON_LOOT_TABLE, ARMOR_LOOT_TABLE, RUNES, CRAFTING_RECIPES
from models import Weapon, Armor, Item, Rune
from psycopg_pool import ConnectionPool
from psycopg.rows import dict_row
import database
# import requests

MATERIAL_LOOT_TABLE = {
    "Iron": {"weight": 10},
    "Wood": {"weight": 10},
    "Leather": {"weight": 10},
    "Cloth": {"weight": 10},
    "Crystal": {"weight": 5},
    "Obsidian": {"weight": 5},
    "Dragon Scale": {"weight": 1},
    "Rune Shard": {"weight": 5},
}

class ItemType(Enum):
    WEAPON = "Weapon"
    ARMOR = "Armor"

def generate_items(
    loot_table: dict[str, dict],
    k: int = 1,
    item_type: ItemType = ItemType.WEAPON
) -> list[Weapon | Armor]:
    '''
    Generates items to be used in the game based on the loot tables and their weights.
    Args:
        k (int): The number of items to choose.
    Returns:
        list[Item]: A list of randomly chosen items based on the weights provided.
    '''
    item_categories = loot_table.keys()
    generated_items = []
    
    if len(item_categories) == 0:
        return generated_items
    
    chosen_categories = random.choices(list(item_categories), k=k)
    
    for category in chosen_categories:
        bases = loot_table[category]["bases"]
        levels = loot_table[category]["level"]
        prefixes = loot_table[category]["prefixes"]
        suffixes = loot_table[category]["suffixes"]
        
        if not bases or not levels or not prefixes or not suffixes:
            continue
            
        chosen_base = random.choices(list(bases.keys()), [bases[base]["weight"] for base in bases.keys()])[0]
        chosen_level = random.choices(list(levels.keys()), [levels[level]["weight"] for level in levels.keys()])[0]
        chosen_prefix = random.choices(list(prefixes.keys()), [prefixes[prefix]["weight"] for prefix in prefixes.keys()])[0]
        chosen_suffix = random.choices(list(suffixes.keys()), [suffixes[suffix]["weight"] for suffix in suffixes.keys()])[0]
        
        tags_from_bases = [(tag, "base") for tag in bases[chosen_base]["tags"]]
        base_stats_from_bases = bases[chosen_base]["base_stats"]
        
        tags_from_levels = [(tag, "level") for tag in levels[chosen_level]["tags"]]
        prefix_tags = [(tag, "prefix") for tag in prefixes[chosen_prefix]["tags"]]
        suffix_tags = [(tag, "suffix") for tag in suffixes[chosen_suffix]["tags"]]
        
        tags = tags_from_bases + tags_from_levels + prefix_tags + suffix_tags
        
        if item_type == ItemType.WEAPON:
            generated_items.append(
                Weapon(
                    base=chosen_base,
                    level=chosen_level,
                    prefix=chosen_prefix,
                    suffix=chosen_suffix,
                    base_damage=base_stats_from_bases["damage"],
                    speed=base_stats_from_bases["speed"],
                    range=base_stats_from_bases["range"],
                    tags=tags,
                    damage_type="magical" if category == "Magic" else "physical"
                )
            )
        elif item_type == ItemType.ARMOR:
            generated_items.append(
                Armor(
                    base=chosen_base,
                    level=chosen_level,
                    prefix=chosen_prefix,
                    suffix=chosen_suffix,
                    base_defense=base_stats_from_bases["defense"],
                    movement_speed=base_stats_from_bases["movement_speed"],
                    base_magic_resistance=base_stats_from_bases["magic_resist"],
                    tags=tags
                )
            )
    
    return generated_items

def generate_runes(loot_table: dict[str, dict], k: int = 1) -> list[Rune]:
    '''
    Generates runes to be used in the game based on the rune loot table.
    Args:
        k (int): The number of runes to choose.
    Returns:
        list[Rune]: A list of generated runes.
    '''
    runes = []
    for _ in range(k):
        chosen_rune = random.choice(list(loot_table.keys()))
        rune_data = loot_table[chosen_rune]
        stat_to_modify, multiplier = next(iter(rune_data["effect"].items()))
        runes.append(
            Rune(
                rune_name=rune_data["rune_name"],
                description=rune_data["description"],
                stat_to_modify=stat_to_modify,
                multiplier=multiplier,
                apply_to=rune_data["apply_to"],
                is_elemental=rune_data["is_elemental"]
            )
        )
    return runes

def generate_materials(loot_table: dict[str, dict], k: int = 1) -> dict[str, int]:
    '''
    Generates materials to be used in the game based on the material loot table.
    Args:
        k (int): The number of materials to choose.
    Returns:
        dict[str, int]: A dictionary of generated materials and their quantities.
    '''
    material_names = list(loot_table.keys())
    weights = [loot_table[m]["weight"] for m in material_names]
    chosen = random.choices(material_names, weights=weights, k=k)
    counts: dict[str, int] = {}
    for material in chosen:
        counts[material] = counts.get(material, 0) + 1
    return counts

def seed_marketplace(connection) -> None:
    '''
    Populates market listings and transactions for items, runes, and materials
    by querying existing seeded users and inventories from the database.
    '''
    now = datetime.now()
    with connection.cursor() as cur:
        cur.execute("SELECT uid FROM users")
        user_ids = [row["uid"] for row in cur.fetchall()]
        if len(user_ids) < 2:
            return

        # Item marketplace seeding
        cur.execute(
            """
            SELECT i.id, i.owner_id
            FROM items i
            WHERE i.is_listed = FALSE
                AND i.is_equipped = FALSE
                AND NOT EXISTS (
                    SELECT 1 FROM item_sockets s WHERE s.item_id = i.id AND s.rune_id IS NOT NULL
                )
            """
        )
        available_items = cur.fetchall()
        random.shuffle(available_items)

        num_active_items = min(30, len(available_items) // 3)
        num_sold_items = min(20, (len(available_items) - num_active_items) // 2)
        num_cancelled_items = min(5, len(available_items) - num_active_items - num_sold_items)

        active_items = available_items[:num_active_items]
        sold_items = available_items[num_active_items:num_active_items + num_sold_items]
        cancelled_items = available_items[
            num_active_items + num_sold_items:num_active_items + num_sold_items + num_cancelled_items
        ]

        for item in active_items:
            price = random.randint(50, 2000)
            listed_at = now - timedelta(days=random.randint(1, 14), hours=random.randint(0, 23))
            cur.execute(
                """
                INSERT INTO item_market_listings (item_id, seller_id, price, status, listed_at)
                VALUES (%s, %s, %s, 'active', %s)
                """,
                (item["id"], item["owner_id"], price, listed_at)
            )
            cur.execute("UPDATE items SET is_listed = TRUE WHERE id = %s", (item["id"],))

        for item in sold_items:
            seller_id = item["owner_id"]
            buyer_id = random.choice([u for u in user_ids if u != seller_id])
            price = random.randint(50, 2000)
            listed_at = now - timedelta(days=random.randint(5, 30), hours=random.randint(0, 23))
            tx_time = listed_at + timedelta(hours=random.randint(1, 72))
            cur.execute(
                """
                INSERT INTO item_market_listings (item_id, seller_id, price, status, listed_at)
                VALUES (%s, %s, %s, 'sold', %s)
                RETURNING id
                """,
                (item["id"], seller_id, price, listed_at)
            )
            listing_row = cur.fetchone()
            if listing_row is not None:
                cur.execute(
                    """
                    INSERT INTO item_market_transactions (
                        listing_id, buyer_id, seller_id, item_id, transaction_price, transaction_time
                    ) VALUES (%s, %s, %s, %s, %s, %s)
                    """,
                    (listing_row["id"], buyer_id, seller_id, item["id"], price, tx_time)
                )
                cur.execute(
                    "UPDATE items SET owner_id = %s, is_listed = FALSE WHERE id = %s",
                    (buyer_id, item["id"])
                )

        for item in cancelled_items:
            price = random.randint(50, 2000)
            listed_at = now - timedelta(days=random.randint(2, 20), hours=random.randint(0, 23))
            cur.execute(
                """
                INSERT INTO item_market_listings (item_id, seller_id, price, status, listed_at)
                VALUES (%s, %s, %s, 'cancelled', %s)
                """,
                (item["id"], item["owner_id"], price, listed_at)
            )

        # Rune marketplace seeding
        cur.execute("SELECT id, owner_id FROM runes WHERE is_slotted = FALSE AND is_listed = FALSE")
        available_runes = cur.fetchall()
        random.shuffle(available_runes)

        num_active_runes = min(20, len(available_runes) // 3)
        num_sold_runes = min(15, (len(available_runes) - num_active_runes) // 2)

        active_runes = available_runes[:num_active_runes]
        sold_runes = available_runes[num_active_runes:num_active_runes + num_sold_runes]

        for rune in active_runes:
            price = random.randint(25, 800)
            listed_at = now - timedelta(days=random.randint(1, 14), hours=random.randint(0, 23))
            cur.execute(
                """
                INSERT INTO rune_market_listings (rune_id, seller_id, price, status, listed_at)
                VALUES (%s, %s, %s, 'active', %s)
                """,
                (rune["id"], rune["owner_id"], price, listed_at)
            )
            cur.execute("UPDATE runes SET is_listed = TRUE WHERE id = %s", (rune["id"],))

        for rune in sold_runes:
            seller_id = rune["owner_id"]
            buyer_id = random.choice([u for u in user_ids if u != seller_id])
            price = random.randint(25, 800)
            listed_at = now - timedelta(days=random.randint(5, 30), hours=random.randint(0, 23))
            tx_time = listed_at + timedelta(hours=random.randint(1, 72))
            cur.execute(
                """
                INSERT INTO rune_market_listings (rune_id, seller_id, price, status, listed_at)
                VALUES (%s, %s, %s, 'sold', %s)
                RETURNING id
                """,
                (rune["id"], seller_id, price, listed_at)
            )
            listing_row = cur.fetchone()
            if listing_row is not None:
                cur.execute(
                    """
                    INSERT INTO rune_market_transactions (
                        listing_id, buyer_id, seller_id, rune_id, transaction_price, transaction_time
                    ) VALUES (%s, %s, %s, %s, %s, %s)
                    """,
                    (listing_row["id"], buyer_id, seller_id, rune["id"], price, tx_time)
                )
                cur.execute(
                    "UPDATE runes SET owner_id = %s, is_listed = FALSE WHERE id = %s",
                    (buyer_id, rune["id"])
                )

        # Material marketplace seeding
        cur.execute("SELECT user_id, material_id, quantity FROM user_materials WHERE quantity >= 5")
        available_materials = cur.fetchall()
        random.shuffle(available_materials)

        num_active_mats = min(15, len(available_materials) // 3)
        num_sold_mats = min(10, (len(available_materials) - num_active_mats) // 2)

        active_mats = available_materials[:num_active_mats]
        sold_mats = available_materials[num_active_mats:num_active_mats + num_sold_mats]

        for mat in active_mats:
            qty = random.randint(1, min(5, mat["quantity"]))
            price_per_unit = random.randint(5, 100)
            listed_at = now - timedelta(days=random.randint(1, 14), hours=random.randint(0, 23))
            cur.execute(
                """
                INSERT INTO material_market_listings (
                    material_id, seller_id, price_per_unit, quantity, status, listed_at
                ) VALUES (%s, %s, %s, %s, 'active', %s)
                """,
                (mat["material_id"], mat["user_id"], price_per_unit, qty, listed_at)
            )

        for mat in sold_mats:
            seller_id = mat["user_id"]
            buyer_id = random.choice([u for u in user_ids if u != seller_id])
            qty = random.randint(1, min(5, mat["quantity"]))
            price_per_unit = random.randint(5, 100)
            total_price = price_per_unit * qty
            listed_at = now - timedelta(days=random.randint(5, 30), hours=random.randint(0, 23))
            tx_time = listed_at + timedelta(hours=random.randint(1, 72))
            cur.execute(
                """
                INSERT INTO material_market_listings (
                    material_id, seller_id, price_per_unit, quantity, status, listed_at
                ) VALUES (%s, %s, %s, %s, 'sold', %s)
                RETURNING id
                """,
                (mat["material_id"], seller_id, price_per_unit, qty, listed_at)
            )
            listing_row = cur.fetchone()
            if listing_row is not None:
                cur.execute(
                    """
                    INSERT INTO material_market_transactions (
                        listing_id, buyer_id, seller_id, material_id, quantity, transaction_price, transaction_time
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s)
                    """,
                    (listing_row["id"], buyer_id, seller_id, mat["material_id"], qty, total_price, tx_time)
                )

    connection.commit()

def main():
    NUM_USERS = 20
    NUM_ITEMS_PER_USER = 10
    NUM_RUNES_PER_USER = 10
    NUM_MATERIALS_PER_USER = 50

    if database.pool.closed:
        database.pool.open()
    database.init_db()

    with database.get_connection() as connection:
        with connection.cursor() as cur:
            cur.executemany(
                "INSERT INTO materials (name, description) VALUES (%s, %s) ON CONFLICT (name) DO NOTHING",
                [(material, f"This is a {material} used for crafting.") for material in MATERIAL_LOOT_TABLE.keys()]
            )
            cur.executemany(
                "INSERT INTO item_types (id, type_name) VALUES (%s, %s) ON CONFLICT (id) DO NOTHING",
                [(enum.value, enum.value) for enum in ItemType]
            )

            cur.execute("SELECT id, name FROM materials")
            material_map: dict[str, int] = {row["name"]: row["id"] for row in cur.fetchall()}

            for item_type_val, base_recipes in CRAFTING_RECIPES.items():
                for base_name, recipe_materials in base_recipes.items():
                    cur.execute(
                        "SELECT id FROM crafting_recipes WHERE result_item_type = %s AND result_base = %s",
                        (item_type_val, base_name)
                    )
                    recipe_row = cur.fetchone()
                    if recipe_row is None:
                        cur.execute(
                            "INSERT INTO crafting_recipes (result_item_type, result_base) VALUES (%s, %s) RETURNING id",
                            (item_type_val, base_name)
                        )
                        recipe_row = cur.fetchone()

                    if recipe_row is not None:
                        recipe_id = recipe_row["id"]
                        for mat_name, qty in recipe_materials.items():
                            cur.execute(
                                """
                                INSERT INTO crafting_recipe_materials (recipe_id, material_id, quantity)
                                VALUES (%s, %s, %s)
                                ON CONFLICT (recipe_id, material_id) DO UPDATE SET quantity = EXCLUDED.quantity
                                """,
                                (recipe_id, material_map[mat_name], qty)
                            )
        connection.commit()

    for i in range(NUM_USERS):
        username = f"user_{i+1}"
        password = f"password_{i+1}"
        gold_balance = random.randint(1000, 10000)
        items = generate_items(WEAPON_LOOT_TABLE, k=NUM_ITEMS_PER_USER, item_type=ItemType.WEAPON) \
            + generate_items(ARMOR_LOOT_TABLE, k=NUM_ITEMS_PER_USER, item_type=ItemType.ARMOR)
        runes = generate_runes(RUNES, k=NUM_RUNES_PER_USER)
        materials = generate_materials(MATERIAL_LOOT_TABLE, k=NUM_MATERIALS_PER_USER)

        # Optionally slot some runes into compatible items
        for item in items:
            if item.num_sockets > 0 and random.random() < 0.35:
                target_type = "weapon" if isinstance(item, Weapon) else "armor"
                for rune in runes:
                    if not rune.is_slotted and rune.apply_to == target_type:
                        item.add_rune(rune)
                        break

        with database.get_connection() as connection:
            with connection.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO users (username, password_hash, gold_balance)
                    VALUES (%s, %s, %s)
                    ON CONFLICT (username) DO NOTHING
                    RETURNING uid
                    """,
                    (username, password, gold_balance)
                )

                row = cur.fetchone()
                user_id = row["uid"] if row is not None else None

                if user_id is not None:
                    rune_db_ids: dict[int, int] = {}
                    for rune in runes:
                        cur.execute(
                            """
                            INSERT INTO runes (
                                owner_id, rune_name, description, stat_to_modify,
                                multiplier, is_slotted, apply_to, is_elemental, is_listed
                            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                            RETURNING id
                            """,
                            (
                                user_id,
                                rune.rune_name,
                                rune.description,
                                rune.stat_to_modify,
                                rune.multiplier,
                                rune.is_slotted,
                                rune.apply_to,
                                rune.is_elemental,
                                False,
                            )
                        )
                        rune_row = cur.fetchone()
                        if rune_row is not None:
                            rune_db_ids[id(rune)] = rune_row["id"]

                    for item in items:
                        item_type_str = ItemType.WEAPON.value if isinstance(item, Weapon) else ItemType.ARMOR.value
                        cur.execute(
                            """
                            INSERT INTO items (
                                owner_id, item_type, name, base, level, prefix, suffix, is_listed, is_equipped
                            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                            RETURNING id
                            """,
                            (
                                user_id,
                                item_type_str,
                                item.name,
                                item.base,
                                item.level,
                                item.prefix or None,
                                item.suffix or None,
                                False,
                                False,
                            )
                        )
                        item_row = cur.fetchone()
                        if item_row is None:
                            continue
                        item_id = item_row["id"]

                        if isinstance(item, Weapon):
                            cur.execute(
                                """
                                INSERT INTO weapons (
                                    item_id, physical_damage, magic_damage, speed, range,
                                    fire_damage, ice_damage, lightning_damage, void_damage, arcane_damage, true_damage
                                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                                """,
                                (
                                    item_id,
                                    item.stats["physical_damage"],
                                    item.stats["magic_damage"],
                                    item.stats["speed"],
                                    item.stats["range"],
                                    item.stats["fire_damage"],
                                    item.stats["ice_damage"],
                                    item.stats["lightning_damage"],
                                    item.stats["void_damage"],
                                    item.stats["arcane_damage"],
                                    item.stats["true_damage"],
                                )
                            )
                        elif isinstance(item, Armor):
                            cur.execute(
                                """
                                INSERT INTO armor (
                                    item_id, defense, movement_speed, magic_resist,
                                    fire_resist, ice_resist, lightning_resist, void_resist, arcane_resist
                                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                                """,
                                (
                                    item_id,
                                    item.stats["defense"],
                                    item.stats["movement_speed"],
                                    item.stats["magic_resist"],
                                    item.stats["fire_resist"],
                                    item.stats["ice_resist"],
                                    item.stats["lightning_resist"],
                                    item.stats["void_resist"],
                                    item.stats["arcane_resist"],
                                )
                            )

                        if item.tags:
                            cur.executemany(
                                """
                                INSERT INTO item_tags (item_id, tag, source)
                                VALUES (%s, %s, %s)
                                ON CONFLICT (item_id, tag, source) DO NOTHING
                                """,
                                [(item_id, tag, source) for tag, source in item.tags]
                            )

                        for socket_idx in range(item.num_sockets):
                            slotted_rune_id = None
                            if socket_idx < len(item.sockets):
                                slotted_rune_id = rune_db_ids.get(id(item.sockets[socket_idx]))
                            cur.execute(
                                """
                                INSERT INTO item_sockets (item_id, socket_index, rune_id)
                                VALUES (%s, %s, %s)
                                ON CONFLICT (item_id, socket_index) DO NOTHING
                                """,
                                (item_id, socket_idx, slotted_rune_id)
                            )

                    for material_name, quantity in materials.items():
                        cur.execute(
                            """
                            INSERT INTO user_materials (user_id, material_id, quantity)
                            VALUES (%s, %s, %s)
                            ON CONFLICT (user_id, material_id)
                            DO UPDATE SET quantity = user_materials.quantity + EXCLUDED.quantity
                            """,
                            (user_id, material_map[material_name], quantity)
                        )
            connection.commit()

    with database.get_connection() as connection:
        seed_marketplace(connection)

    print("Database seeded successfully.")

if __name__ == "__main__":
    main()
    database.pool.close()