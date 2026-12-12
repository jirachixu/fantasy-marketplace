from contextlib import asynccontextmanager
import random
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from constants import WEAPON_LOOT_TABLE, ARMOR_LOOT_TABLE
from database import pool, get_connection, init_db
from models import Weapon, Armor

@asynccontextmanager
async def lifespan(app: FastAPI):
    print("Starting up...")
    if pool.closed:
        pool.open()
    # use psql fantasy_marketplace in terminal to connect to database, \dt to see tables, \d <table_name> to see table schema
    init_db()
    try:
        yield
    finally:
        pool.close()
        print("Shutting down...")

# run with uvicorn app:app --reload
app = FastAPI(lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class AuthRequest(BaseModel):
    username: str
    password: str

class EquipRequest(BaseModel):
    is_equipped: bool

class CreateItemListingRequest(BaseModel):
    item_id: int
    seller_id: int
    price: int

class CreateRuneListingRequest(BaseModel):
    rune_id: int
    seller_id: int
    price: int

class CreateMaterialListingRequest(BaseModel):
    material_id: int
    seller_id: int
    price_per_unit: int
    quantity: int

class UpdatePriceRequest(BaseModel):
    price: int

class BuyListingRequest(BaseModel):
    buyer_id: int

class CraftRequest(BaseModel):
    user_id: int
    recipe_id: int

class SlotRuneRequest(BaseModel):
    user_id: int
    rune_id: int

class UnslotRuneRequest(BaseModel):
    user_id: int

@app.get("/")
async def root():
    return {"message": "Hello, World!"}

@app.post("/auth/login")
def login(payload: AuthRequest):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT uid, username, password_hash, gold_balance FROM users WHERE username = %s",
                (payload.username,)
            )
            user = cur.fetchone()
            if not user or user["password_hash"] != payload.password:
                raise HTTPException(status_code=401, detail="Invalid username or password")
            return {
                "uid": user["uid"],
                "username": user["username"],
                "gold_balance": user["gold_balance"],
            }

@app.post("/auth/register")
def register(payload: AuthRequest):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT uid FROM users WHERE username = %s", (payload.username,))
            if cur.fetchone():
                raise HTTPException(status_code=400, detail="Username already exists")
            cur.execute(
                """
                INSERT INTO users (username, password_hash, gold_balance)
                VALUES (%s, %s, 1000)
                RETURNING uid, username, gold_balance
                """,
                (payload.username, payload.password)
            )
            user = cur.fetchone()
        conn.commit()
        return user

@app.get("/users/{uid}")
def get_user(uid: int):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT uid, username, gold_balance FROM users WHERE uid = %s",
                (uid,)
            )
            user = cur.fetchone()
            if not user:
                raise HTTPException(status_code=404, detail="User not found")
            return user


@app.get("/users/{uid}/items")
def get_user_items(uid: int):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    i.id, i.item_type, i.name, i.base, i.level, i.prefix, i.suffix,
                    i.is_listed, i.is_equipped,
                    w.physical_damage, w.magic_damage, w.speed, w.range,
                    w.fire_damage, w.ice_damage, w.lightning_damage, w.void_damage, w.arcane_damage, w.true_damage,
                    a.defense, a.magic_resist, a.movement_speed,
                    a.fire_resist, a.ice_resist, a.lightning_resist, a.void_resist, a.arcane_resist,
                    COALESCE(
                        ARRAY_AGG(t.tag) FILTER (WHERE t.tag IS NOT NULL),
                        '{}'
                    ) AS tags
                FROM items i
                LEFT JOIN weapons w ON w.item_id = i.id
                LEFT JOIN armor a ON a.item_id = i.id
                LEFT JOIN item_tags t ON t.item_id = i.id
                WHERE i.owner_id = %s
                GROUP BY
                    i.id, w.item_id, a.item_id
                ORDER BY i.id DESC
                """,
                (uid,)
            )
            items = cur.fetchall()

            cur.execute(
                """
                SELECT
                    s.item_id, s.socket_index, s.rune_id,
                    r.rune_name, r.stat_to_modify, r.multiplier, r.is_elemental
                FROM item_sockets s
                JOIN items i ON i.id = s.item_id
                LEFT JOIN runes r ON r.id = s.rune_id
                WHERE i.owner_id = %s
                ORDER BY s.item_id, s.socket_index ASC
                """,
                (uid,)
            )
            socket_rows = cur.fetchall()

            sockets_by_item: dict[int, list[dict]] = {}
            for row in socket_rows:
                sockets_by_item.setdefault(row["item_id"], []).append({
                    "socket_index": row["socket_index"],
                    "rune_id": row["rune_id"],
                    "rune_name": row["rune_name"],
                    "stat_to_modify": row["stat_to_modify"],
                    "multiplier": row["multiplier"],
                    "is_elemental": row["is_elemental"],
                })

            for item in items:
                item_sockets = sockets_by_item.get(item["id"], [])
                item["sockets"] = item_sockets
                item["total_sockets"] = len(item_sockets)
                item["open_sockets"] = sum(1 for s in item_sockets if s["rune_id"] is None)

            return items

@app.get("/users/{uid}/runes")
def get_user_runes(uid: int):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    r.id, r.rune_name, r.description, r.stat_to_modify, r.multiplier,
                    r.is_slotted, r.apply_to, r.is_elemental, r.is_listed,
                    s.item_id AS slotted_item_id,
                    i.name AS slotted_item_name
                FROM runes r
                LEFT JOIN item_sockets s ON s.rune_id = r.id
                LEFT JOIN items i ON i.id = s.item_id
                WHERE r.owner_id = %s
                ORDER BY r.id DESC
                """,
                (uid,)
            )
            return cur.fetchall()

@app.get("/users/{uid}/materials")
def get_user_materials(uid: int):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT m.id AS material_id, m.name, m.description, um.quantity
                FROM user_materials um
                JOIN materials m ON m.id = um.material_id
                WHERE um.user_id = %s
                ORDER BY m.name ASC
                """,
                (uid,)
            )
            return cur.fetchall()

@app.patch("/items/{item_id}/equip")
def toggle_equip_item(item_id: int, payload: EquipRequest):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE items SET is_equipped = %s WHERE id = %s AND is_listed = FALSE RETURNING id",
                (payload.is_equipped, item_id)
            )
            if not cur.fetchone():
                raise HTTPException(status_code=400, detail="Cannot equip or unequip this item")
        conn.commit()
    return {"status": "ok"}

WEAPON_ELEMENTAL_COLS = {
    "fire_damage": "fire_damage",
    "ice_damage": "ice_damage",
    "lightning_damage": "lightning_damage",
    "arcane_damage": "arcane_damage",
    "void_damage": "void_damage",
}

ARMOR_STAT_COLS = {
    "defense": "defense",
    "movement_speed": "movement_speed",
    "magic_resist": "magic_resist",
}

ARMOR_ELEMENTAL_COLS = {
    "fire_resist": "fire_resist",
    "ice_resist": "ice_resist",
    "lightning_resist": "lightning_resist",
    "arcane_resist": "arcane_resist",
    "void_resist": "void_resist",
}

def _apply_rune_stat_change(
    cur,
    item_id: int,
    item_type: str,
    stat: str,
    multiplier: float,
    is_elemental: bool,
    unslot: bool = False,
) -> None:
    if item_type == "Weapon":
        if is_elemental and stat in WEAPON_ELEMENTAL_COLS:
            col = WEAPON_ELEMENTAL_COLS[stat]
            delta = -4.0 if unslot else 4.0
            cur.execute(
                f"UPDATE weapons SET {col} = GREATEST(0, {col} + %s) WHERE item_id = %s",
                (delta, item_id),
            )
        elif stat == "damage":
            factor = (1.0 / multiplier) if unslot else multiplier
            cur.execute(
                """
                UPDATE weapons
                SET physical_damage = ROUND((physical_damage * %s)::numeric, 2),
                    magic_damage = ROUND((magic_damage * %s)::numeric, 2)
                WHERE item_id = %s
                """,
                (factor, factor, item_id),
            )
        elif stat == "speed":
            factor = (1.0 / multiplier) if unslot else multiplier
            cur.execute(
                "UPDATE weapons SET speed = ROUND((speed * %s)::numeric, 2) WHERE item_id = %s",
                (factor, item_id),
            )
    elif item_type == "Armor":
        if is_elemental and stat in ARMOR_ELEMENTAL_COLS:
            col = ARMOR_ELEMENTAL_COLS[stat]
            delta = 0.25 if unslot else -0.25
            cur.execute(
                f"UPDATE armor SET {col} = ROUND(({col} + %s)::numeric, 2) WHERE item_id = %s",
                (delta, item_id),
            )
        elif stat in ARMOR_STAT_COLS:
            col = ARMOR_STAT_COLS[stat]
            factor = (1.0 / multiplier) if unslot else multiplier
            cur.execute(
                f"UPDATE armor SET {col} = ROUND(({col} * %s)::numeric, 2) WHERE item_id = %s",
                (factor, item_id),
            )

@app.post("/items/{item_id}/slot-rune")
def slot_rune_into_item(item_id: int, payload: SlotRuneRequest):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, owner_id, item_type, name, is_listed FROM items WHERE id = %s FOR UPDATE",
                (item_id,)
            )
            item = cur.fetchone()
            if not item or item["owner_id"] != payload.user_id:
                raise HTTPException(status_code=400, detail="Item not owned by user")
            if item["is_listed"]:
                raise HTTPException(status_code=400, detail="Cannot slot a rune into a listed item")

            cur.execute(
                """
                SELECT id, owner_id, rune_name, stat_to_modify, multiplier,
                    is_slotted, apply_to, is_elemental, is_listed
                FROM runes
                WHERE id = %s FOR UPDATE
                """,
                (payload.rune_id,)
            )
            rune = cur.fetchone()
            if not rune or rune["owner_id"] != payload.user_id:
                raise HTTPException(status_code=400, detail="Rune not owned by user")
            if rune["is_listed"] or rune["is_slotted"]:
                raise HTTPException(status_code=400, detail="Rune is already listed or slotted")
            if rune["apply_to"].lower() != item["item_type"].lower():
                raise HTTPException(
                    status_code=400,
                    detail=f"Rune applies to {rune['apply_to']}, not {item['item_type']}"
                )

            cur.execute(
                """
                SELECT socket_index
                FROM item_sockets
                WHERE item_id = %s AND rune_id IS NULL
                ORDER BY socket_index ASC
                LIMIT 1
                FOR UPDATE
                """,
                (item_id,)
            )
            socket_row = cur.fetchone()
            if not socket_row:
                raise HTTPException(status_code=400, detail="No open sockets available on this item")

            cur.execute(
                "UPDATE item_sockets SET rune_id = %s WHERE item_id = %s AND socket_index = %s",
                (rune["id"], item_id, socket_row["socket_index"])
            )
            cur.execute(
                "UPDATE runes SET is_slotted = TRUE WHERE id = %s",
                (rune["id"],)
            )
            _apply_rune_stat_change(
                cur,
                item_id=item_id,
                item_type=item["item_type"],
                stat=rune["stat_to_modify"],
                multiplier=rune["multiplier"],
                is_elemental=rune["is_elemental"],
                unslot=False,
            )
        conn.commit()
    return {
        "status": "slotted",
        "item_id": item_id,
        "item_name": item["name"],
        "rune_id": rune["id"],
        "rune_name": rune["rune_name"],
        "socket_index": socket_row["socket_index"],
    }

@app.post("/runes/{rune_id}/unslot")
def unslot_rune_from_item(rune_id: int, payload: UnslotRuneRequest):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, owner_id, rune_name, stat_to_modify, multiplier,
                    is_slotted, apply_to, is_elemental
                FROM runes
                WHERE id = %s FOR UPDATE
                """,
                (rune_id,)
            )
            rune = cur.fetchone()
            if not rune or rune["owner_id"] != payload.user_id:
                raise HTTPException(status_code=400, detail="Rune not owned by user")
            if not rune["is_slotted"]:
                raise HTTPException(status_code=400, detail="Rune is not currently slotted")

            cur.execute(
                "SELECT item_id, socket_index FROM item_sockets WHERE rune_id = %s FOR UPDATE",
                (rune_id,)
            )
            socket_row = cur.fetchone()
            if not socket_row:
                cur.execute("UPDATE runes SET is_slotted = FALSE WHERE id = %s", (rune_id,))
                conn.commit()
                return {"status": "unslotted"}

            cur.execute(
                "SELECT id, owner_id, item_type, name, is_listed FROM items WHERE id = %s FOR UPDATE",
                (socket_row["item_id"],)
            )
            item = cur.fetchone()
            if item and item["is_listed"]:
                raise HTTPException(status_code=400, detail="Cannot unslot rune from an item listed on the market")

            cur.execute(
                "UPDATE item_sockets SET rune_id = NULL WHERE item_id = %s AND socket_index = %s",
                (socket_row["item_id"], socket_row["socket_index"])
            )
            cur.execute(
                "UPDATE runes SET is_slotted = FALSE WHERE id = %s",
                (rune_id,)
            )
            if item:
                _apply_rune_stat_change(
                    cur,
                    item_id=item["id"],
                    item_type=item["item_type"],
                    stat=rune["stat_to_modify"],
                    multiplier=rune["multiplier"],
                    is_elemental=rune["is_elemental"],
                    unslot=True,
                )
        conn.commit()
    return {
        "status": "unslotted",
        "rune_id": rune_id,
        "rune_name": rune["rune_name"],
        "item_id": item["id"] if item else None,
        "item_name": item["name"] if item else None,
    }

@app.get("/crafting/recipes")
def get_crafting_recipes():
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT r.id, r.result_item_type, r.result_base,
                    m.id AS material_id, m.name AS material_name, crm.quantity
                FROM crafting_recipes r
                JOIN crafting_recipe_materials crm ON crm.recipe_id = r.id
                JOIN materials m ON m.id = crm.material_id
                ORDER BY r.id ASC
                """
            )
            rows = cur.fetchall()
            recipes_map: dict[int, dict] = {}
            for row in rows:
                rid = row["id"]
                if rid not in recipes_map:
                    recipes_map[rid] = {
                        "id": rid,
                        "result_item_type": row["result_item_type"],
                        "result_base": row["result_base"],
                        "materials": [],
                    }
                recipes_map[rid]["materials"].append({
                    "material_id": row["material_id"],
                    "name": row["material_name"],
                    "quantity": row["quantity"],
                })
            return list(recipes_map.values())

@app.post("/crafting/craft")
def craft_item(payload: CraftRequest):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, result_item_type, result_base FROM crafting_recipes WHERE id = %s",
                (payload.recipe_id,)
            )
            recipe = cur.fetchone()
            if not recipe:
                raise HTTPException(status_code=404, detail="Recipe not found")

            cur.execute(
                "SELECT material_id, quantity FROM crafting_recipe_materials WHERE recipe_id = %s",
                (payload.recipe_id,)
            )
            reqs = cur.fetchall()

            for req in reqs:
                cur.execute(
                    "SELECT quantity FROM user_materials WHERE user_id = %s AND material_id = %s FOR UPDATE",
                    (payload.user_id, req["material_id"])
                )
                um = cur.fetchone()
                if not um or um["quantity"] < req["quantity"]:
                    raise HTTPException(status_code=400, detail="Insufficient materials to craft")

            for req in reqs:
                cur.execute(
                    "UPDATE user_materials SET quantity = quantity - %s WHERE user_id = %s AND material_id = %s",
                    (req["quantity"], payload.user_id, req["material_id"])
                )

            item_type = recipe["result_item_type"]
            base_name = recipe["result_base"]
            loot_table = WEAPON_LOOT_TABLE if item_type == "Weapon" else ARMOR_LOOT_TABLE

            chosen_cat = None
            for cat, cat_data in loot_table.items():
                if base_name in cat_data["bases"]:
                    chosen_cat = cat
                    break

            if not chosen_cat:
                raise HTTPException(status_code=400, detail="Base not found in loot table")

            cat_data = loot_table[chosen_cat]
            bases = cat_data["bases"]
            levels = cat_data["level"]
            prefixes = cat_data["prefixes"]
            suffixes = cat_data["suffixes"]

            chosen_level = random.choices(
                list(levels.keys()), [levels[l]["weight"] for l in levels.keys()]
            )[0]
            chosen_prefix = random.choices(
                list(prefixes.keys()), [prefixes[p]["weight"] for p in prefixes.keys()]
            )[0]
            chosen_suffix = random.choices(
                list(suffixes.keys()), [suffixes[s]["weight"] for s in suffixes.keys()]
            )[0]

            tags = (
                [(t, "base") for t in bases[base_name]["tags"]]
                + [(t, "level") for t in levels[chosen_level]["tags"]]
                + [(t, "prefix") for t in prefixes[chosen_prefix]["tags"]]
                + [(t, "suffix") for t in suffixes[chosen_suffix]["tags"]]
            )
            base_stats = bases[base_name]["base_stats"]

            if item_type == "Weapon":
                crafted_obj = Weapon(
                    base=base_name,
                    level=chosen_level,
                    prefix=chosen_prefix,
                    suffix=chosen_suffix,
                    base_damage=base_stats["damage"],
                    speed=base_stats["speed"],
                    range=base_stats["range"],
                    tags=tags,
                    damage_type="magical" if chosen_cat == "Magic" else "physical",
                )
            else:
                crafted_obj = Armor(
                    base=base_name,
                    level=chosen_level,
                    prefix=chosen_prefix,
                    suffix=chosen_suffix,
                    base_defense=base_stats["defense"],
                    movement_speed=base_stats["movement_speed"],
                    base_magic_resistance=base_stats["magic_resist"],
                    tags=tags,
                )

            cur.execute(
                """
                INSERT INTO items (
                    owner_id, item_type, name, base, level, prefix, suffix, is_listed, is_equipped
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, FALSE, FALSE)
                RETURNING id, name
                """,
                (
                    payload.user_id,
                    item_type,
                    crafted_obj.name,
                    crafted_obj.base,
                    crafted_obj.level,
                    crafted_obj.prefix or None,
                    crafted_obj.suffix or None,
                )
            )
            item_row = cur.fetchone()
            item_id = item_row["id"] if item_row else None

            if isinstance(crafted_obj, Weapon):
                cur.execute(
                    """
                    INSERT INTO weapons (
                        item_id, physical_damage, magic_damage, speed, range,
                        fire_damage, ice_damage, lightning_damage, void_damage, arcane_damage, true_damage
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        item_id,
                        crafted_obj.stats["physical_damage"],
                        crafted_obj.stats["magic_damage"],
                        crafted_obj.stats["speed"],
                        crafted_obj.stats["range"],
                        crafted_obj.stats["fire_damage"],
                        crafted_obj.stats["ice_damage"],
                        crafted_obj.stats["lightning_damage"],
                        crafted_obj.stats["void_damage"],
                        crafted_obj.stats["arcane_damage"],
                        crafted_obj.stats["true_damage"],
                    )
                )
            elif isinstance(crafted_obj, Armor):
                cur.execute(
                    """
                    INSERT INTO armor (
                        item_id, defense, movement_speed, magic_resist,
                        fire_resist, ice_resist, lightning_resist, void_resist, arcane_resist
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    (
                        item_id,
                        crafted_obj.stats["defense"],
                        crafted_obj.stats["movement_speed"],
                        crafted_obj.stats["magic_resist"],
                        crafted_obj.stats["fire_resist"],
                        crafted_obj.stats["ice_resist"],
                        crafted_obj.stats["lightning_resist"],
                        crafted_obj.stats["void_resist"],
                        crafted_obj.stats["arcane_resist"],
                    )
                )

            if crafted_obj.tags:
                cur.executemany(
                    """
                    INSERT INTO item_tags (item_id, tag, source)
                    VALUES (%s, %s, %s)
                    ON CONFLICT (item_id, tag, source) DO NOTHING
                    """,
                    [(item_id, t, src) for t, src in crafted_obj.tags]
                )

            for s_idx in range(crafted_obj.num_sockets):
                cur.execute(
                    "INSERT INTO item_sockets (item_id, socket_index, rune_id) VALUES (%s, %s, NULL)",
                    (item_id, s_idx)
                )

        conn.commit()
        return {"id": item_id, "name": item_row["name"] if item_row else ""}

@app.get("/market/options")
def get_market_filter_options():
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT type_name FROM item_types ORDER BY type_name")
            item_types = [r["type_name"] for r in cur.fetchall()]

            cur.execute("SELECT DISTINCT base FROM items ORDER BY base")
            bases = [r["base"] for r in cur.fetchall()]

            cur.execute("SELECT DISTINCT level FROM items ORDER BY level")
            levels = [r["level"] for r in cur.fetchall()]

            cur.execute("SELECT DISTINCT tag FROM item_tags ORDER BY tag")
            tags = [r["tag"] for r in cur.fetchall()]

            cur.execute("SELECT name FROM materials ORDER BY name")
            materials = [r["name"] for r in cur.fetchall()]

            cur.execute("SELECT DISTINCT stat_to_modify FROM runes ORDER BY stat_to_modify")
            rune_stats = [r["stat_to_modify"] for r in cur.fetchall()]

            return {
                "item_types": item_types,
                "bases": bases,
                "levels": levels,
                "tags": tags,
                "materials": materials,
                "rune_stats": rune_stats,
            }

@app.get("/market/items")
def get_item_listings():
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    l.id, l.item_id, l.seller_id, u.username AS seller_username,
                    i.name AS item_name, i.item_type, i.base, i.level,
                    w.physical_damage, w.magic_damage, w.speed,
                    a.defense, a.magic_resist,
                    l.price, l.status, l.listed_at,
                    COALESCE(
                        ARRAY_AGG(t.tag) FILTER (WHERE t.tag IS NOT NULL),
                        '{}'
                    ) AS tags
                FROM item_market_listings l
                JOIN items i ON i.id = l.item_id
                LEFT JOIN users u ON u.uid = l.seller_id
                LEFT JOIN weapons w ON w.item_id = i.id
                LEFT JOIN armor a ON a.item_id = i.id
                LEFT JOIN item_tags t ON t.item_id = i.id
                GROUP BY l.id, i.id, u.uid, w.item_id, a.item_id
                ORDER BY l.listed_at DESC
                """
            )
            return cur.fetchall()

@app.post("/market/items")
def create_item_listing(payload: CreateItemListingRequest):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT owner_id, is_listed, is_equipped FROM items WHERE id = %s FOR UPDATE",
                (payload.item_id,)
            )
            item = cur.fetchone()
            if not item or item["owner_id"] != payload.seller_id:
                raise HTTPException(status_code=400, detail="Item not owned by seller")
            if item["is_listed"] or item["is_equipped"]:
                raise HTTPException(status_code=400, detail="Item is already listed or equipped")

            cur.execute(
                """
                INSERT INTO item_market_listings (item_id, seller_id, price, status)
                VALUES (%s, %s, %s, 'active')
                RETURNING id
                """,
                (payload.item_id, payload.seller_id, payload.price)
            )
            listing = cur.fetchone()
            cur.execute("UPDATE items SET is_listed = TRUE WHERE id = %s", (payload.item_id,))
        conn.commit()
        return listing

@app.patch("/market/items/{listing_id}")
def update_item_listing_price(listing_id: int, payload: UpdatePriceRequest):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE item_market_listings SET price = %s WHERE id = %s AND status = 'active' RETURNING id",
                (payload.price, listing_id)
            )
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Active listing not found")
        conn.commit()
    return {"status": "ok"}

@app.delete("/market/items/{listing_id}")
def cancel_item_listing(listing_id: int):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE item_market_listings SET status = 'cancelled' WHERE id = %s AND status = 'active' RETURNING item_id",
                (listing_id,)
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Active listing not found")
            cur.execute("UPDATE items SET is_listed = FALSE WHERE id = %s", (row["item_id"],))
        conn.commit()
    return {"status": "cancelled"}

@app.post("/market/items/{listing_id}/buy")
def buy_item_listing(listing_id: int, payload: BuyListingRequest):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, item_id, seller_id, price, status FROM item_market_listings WHERE id = %s FOR UPDATE",
                (listing_id,)
            )
            listing = cur.fetchone()
            if not listing or listing["status"] != "active":
                raise HTTPException(status_code=400, detail="Listing is not active")
            if listing["seller_id"] == payload.buyer_id:
                raise HTTPException(status_code=400, detail="Cannot buy your own listing")

            cur.execute("SELECT gold_balance FROM users WHERE uid = %s FOR UPDATE", (payload.buyer_id,))
            buyer = cur.fetchone()
            if not buyer or buyer["gold_balance"] < listing["price"]:
                raise HTTPException(status_code=400, detail="Insufficient gold balance")

            cur.execute(
                "UPDATE users SET gold_balance = gold_balance - %s WHERE uid = %s RETURNING gold_balance",
                (listing["price"], payload.buyer_id)
            )
            updated_buyer = cur.fetchone()
            cur.execute(
                "UPDATE users SET gold_balance = gold_balance + %s WHERE uid = %s",
                (listing["price"], listing["seller_id"])
            )
            cur.execute(
                "UPDATE item_market_listings SET status = 'sold' WHERE id = %s",
                (listing_id,)
            )
            cur.execute(
                "UPDATE items SET owner_id = %s, is_listed = FALSE WHERE id = %s",
                (payload.buyer_id, listing["item_id"])
            )
            cur.execute(
                """
                UPDATE runes
                SET owner_id = %s
                WHERE id IN (
                    SELECT rune_id FROM item_sockets WHERE item_id = %s AND rune_id IS NOT NULL
                )
                """,
                (payload.buyer_id, listing["item_id"])
            )
            cur.execute(
                """
                INSERT INTO item_market_transactions (
                    listing_id, buyer_id, seller_id, item_id, transaction_price
                ) VALUES (%s, %s, %s, %s, %s)
                """,
                (listing_id, payload.buyer_id, listing["seller_id"], listing["item_id"], listing["price"])
            )
        conn.commit()
    return {
        "status": "purchased",
        "new_gold_balance": updated_buyer["gold_balance"] if updated_buyer else None,
    }

@app.get("/market/runes")
def get_rune_listings():
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    l.id, l.rune_id, l.seller_id, u.username AS seller_username,
                    r.rune_name, r.description, r.stat_to_modify, r.multiplier,
                    r.apply_to, r.is_elemental,
                    l.price, l.status, l.listed_at
                FROM rune_market_listings l
                JOIN runes r ON r.id = l.rune_id
                LEFT JOIN users u ON u.uid = l.seller_id
                ORDER BY l.listed_at DESC
                """
            )
            return cur.fetchall()

@app.post("/market/runes")
def create_rune_listing(payload: CreateRuneListingRequest):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT owner_id, is_listed, is_slotted FROM runes WHERE id = %s FOR UPDATE",
                (payload.rune_id,)
            )
            rune = cur.fetchone()
            if not rune or rune["owner_id"] != payload.seller_id:
                raise HTTPException(status_code=400, detail="Rune not owned by seller")
            if rune["is_listed"] or rune["is_slotted"]:
                raise HTTPException(status_code=400, detail="Rune is already listed or slotted")

            cur.execute(
                """
                INSERT INTO rune_market_listings (rune_id, seller_id, price, status)
                VALUES (%s, %s, %s, 'active')
                RETURNING id
                """,
                (payload.rune_id, payload.seller_id, payload.price)
            )
            listing = cur.fetchone()
            cur.execute("UPDATE runes SET is_listed = TRUE WHERE id = %s", (payload.rune_id,))
        conn.commit()
        return listing

@app.patch("/market/runes/{listing_id}")
def update_rune_listing_price(listing_id: int, payload: UpdatePriceRequest):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE rune_market_listings SET price = %s WHERE id = %s AND status = 'active' RETURNING id",
                (payload.price, listing_id)
            )
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Active rune listing not found")
        conn.commit()
    return {"status": "ok"}

@app.delete("/market/runes/{listing_id}")
def cancel_rune_listing(listing_id: int):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE rune_market_listings SET status = 'cancelled' WHERE id = %s AND status = 'active' RETURNING rune_id",
                (listing_id,)
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Active rune listing not found")
            cur.execute("UPDATE runes SET is_listed = FALSE WHERE id = %s", (row["rune_id"],))
        conn.commit()
    return {"status": "cancelled"}

@app.post("/market/runes/{listing_id}/buy")
def buy_rune_listing(listing_id: int, payload: BuyListingRequest):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT id, rune_id, seller_id, price, status FROM rune_market_listings WHERE id = %s FOR UPDATE",
                (listing_id,)
            )
            listing = cur.fetchone()
            if not listing or listing["status"] != "active":
                raise HTTPException(status_code=400, detail="Listing is not active")
            if listing["seller_id"] == payload.buyer_id:
                raise HTTPException(status_code=400, detail="Cannot buy your own listing")

            cur.execute("SELECT gold_balance FROM users WHERE uid = %s FOR UPDATE", (payload.buyer_id,))
            buyer = cur.fetchone()
            if not buyer or buyer["gold_balance"] < listing["price"]:
                raise HTTPException(status_code=400, detail="Insufficient gold balance")

            cur.execute(
                "UPDATE users SET gold_balance = gold_balance - %s WHERE uid = %s RETURNING gold_balance",
                (listing["price"], payload.buyer_id)
            )
            updated_buyer = cur.fetchone()
            cur.execute(
                "UPDATE users SET gold_balance = gold_balance + %s WHERE uid = %s",
                (listing["price"], listing["seller_id"])
            )
            cur.execute(
                "UPDATE rune_market_listings SET status = 'sold' WHERE id = %s",
                (listing_id,)
            )
            cur.execute(
                "UPDATE runes SET owner_id = %s, is_listed = FALSE WHERE id = %s",
                (payload.buyer_id, listing["rune_id"])
            )
            cur.execute(
                """
                INSERT INTO rune_market_transactions (
                    listing_id, buyer_id, seller_id, rune_id, transaction_price
                ) VALUES (%s, %s, %s, %s, %s)
                """,
                (listing_id, payload.buyer_id, listing["seller_id"], listing["rune_id"], listing["price"])
            )
        conn.commit()
    return {
        "status": "purchased",
        "new_gold_balance": updated_buyer["gold_balance"] if updated_buyer else None,
    }

@app.get("/market/materials")
def get_material_listings():
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT
                    l.id, l.material_id, l.seller_id, u.username AS seller_username,
                    m.name AS material_name,
                    l.price_per_unit, l.quantity, l.status, l.listed_at
                FROM material_market_listings l
                JOIN materials m ON m.id = l.material_id
                LEFT JOIN users u ON u.uid = l.seller_id
                ORDER BY l.listed_at DESC
                """
            )
            return cur.fetchall()

@app.post("/market/materials")
def create_material_listing(payload: CreateMaterialListingRequest):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "SELECT quantity FROM user_materials WHERE user_id = %s AND material_id = %s FOR UPDATE",
                (payload.seller_id, payload.material_id)
            )
            um = cur.fetchone()
            if not um or um["quantity"] < payload.quantity:
                raise HTTPException(status_code=400, detail="Insufficient materials")

            cur.execute(
                "UPDATE user_materials SET quantity = quantity - %s WHERE user_id = %s AND material_id = %s",
                (payload.quantity, payload.seller_id, payload.material_id)
            )
            cur.execute(
                """
                INSERT INTO material_market_listings (
                    material_id, seller_id, price_per_unit, quantity, status
                ) VALUES (%s, %s, %s, %s, 'active')
                RETURNING id
                """,
                (payload.material_id, payload.seller_id, payload.price_per_unit, payload.quantity)
            )
            listing = cur.fetchone()
        conn.commit()
        return listing

@app.patch("/market/materials/{listing_id}")
def update_material_listing_price(listing_id: int, payload: UpdatePriceRequest):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                "UPDATE material_market_listings SET price_per_unit = %s WHERE id = %s AND status = 'active' RETURNING id",
                (payload.price, listing_id)
            )
            if not cur.fetchone():
                raise HTTPException(status_code=404, detail="Active material listing not found")
        conn.commit()
    return {"status": "ok"}

@app.delete("/market/materials/{listing_id}")
def cancel_material_listing(listing_id: int):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                UPDATE material_market_listings
                SET status = 'cancelled'
                WHERE id = %s AND status = 'active'
                RETURNING seller_id, material_id, quantity
                """,
                (listing_id,)
            )
            row = cur.fetchone()
            if not row:
                raise HTTPException(status_code=404, detail="Active material listing not found")
            cur.execute(
                """
                INSERT INTO user_materials (user_id, material_id, quantity)
                VALUES (%s, %s, %s)
                ON CONFLICT (user_id, material_id)
                DO UPDATE SET quantity = user_materials.quantity + EXCLUDED.quantity
                """,
                (row["seller_id"], row["material_id"], row["quantity"])
            )
        conn.commit()
    return {"status": "cancelled"}

@app.post("/market/materials/{listing_id}/buy")
def buy_material_listing(listing_id: int, payload: BuyListingRequest):
    with get_connection() as conn:
        with conn.cursor() as cur:
            cur.execute(
                """
                SELECT id, material_id, seller_id, price_per_unit, quantity, status
                FROM material_market_listings
                WHERE id = %s FOR UPDATE
                """,
                (listing_id,)
            )
            listing = cur.fetchone()
            if not listing or listing["status"] != "active":
                raise HTTPException(status_code=400, detail="Listing is not active")
            if listing["seller_id"] == payload.buyer_id:
                raise HTTPException(status_code=400, detail="Cannot buy your own listing")

            total_price = listing["price_per_unit"] * listing["quantity"]
            cur.execute("SELECT gold_balance FROM users WHERE uid = %s FOR UPDATE", (payload.buyer_id,))
            buyer = cur.fetchone()
            if not buyer or buyer["gold_balance"] < total_price:
                raise HTTPException(status_code=400, detail="Insufficient gold balance")

            cur.execute(
                "UPDATE users SET gold_balance = gold_balance - %s WHERE uid = %s RETURNING gold_balance",
                (total_price, payload.buyer_id)
            )
            updated_buyer = cur.fetchone()
            cur.execute(
                "UPDATE users SET gold_balance = gold_balance + %s WHERE uid = %s",
                (total_price, listing["seller_id"])
            )
            cur.execute(
                "UPDATE material_market_listings SET status = 'sold' WHERE id = %s",
                (listing_id,)
            )
            cur.execute(
                """
                INSERT INTO user_materials (user_id, material_id, quantity)
                VALUES (%s, %s, %s)
                ON CONFLICT (user_id, material_id)
                DO UPDATE SET quantity = user_materials.quantity + EXCLUDED.quantity
                """,
                (payload.buyer_id, listing["material_id"], listing["quantity"])
            )
            cur.execute(
                """
                INSERT INTO material_market_transactions (
                    listing_id, buyer_id, seller_id, material_id, quantity, transaction_price
                ) VALUES (%s, %s, %s, %s, %s, %s)
                """,
                (
                    listing_id,
                    payload.buyer_id,
                    listing["seller_id"],
                    listing["material_id"],
                    listing["quantity"],
                    total_price,
                )
            )
        conn.commit()
    return {
        "status": "purchased",
        "new_gold_balance": updated_buyer["gold_balance"] if updated_buyer else None,
    }
