"use client";

import { useEffect, useMemo, useState } from "react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

interface UserSession {
	uid: number;
	username: string;
	gold_balance: number;
}

interface ItemSocket {
	socket_index: number;
	rune_id: number | null;
	rune_name?: string | null;
	stat_to_modify?: string | null;
	multiplier?: number | null;
	is_elemental?: boolean | null;
}

interface InventoryItem {
	id: number;
	item_type: "Weapon" | "Armor";
	name: string;
	base: string;
	level: string;
	prefix?: string | null;
	suffix?: string | null;
	is_listed: boolean;
	is_equipped: boolean;
	physical_damage?: number;
	magic_damage?: number;
	speed?: number;
	range?: number;
	defense?: number;
	magic_resist?: number;
	movement_speed?: number;
	tags?: string[];
	sockets?: ItemSocket[];
	total_sockets?: number;
	open_sockets?: number;
}

interface InventoryRune {
	id: number;
	rune_name: string;
	description: string;
	stat_to_modify: string;
	multiplier: number;
	is_slotted: boolean;
	apply_to: "weapon" | "armor";
	is_elemental: boolean;
	is_listed: boolean;
	slotted_item_id?: number | null;
	slotted_item_name?: string | null;
}

interface InventoryMaterial {
	material_id: number;
	name: string;
	description?: string;
	quantity: number;
}

interface CraftingRecipe {
	id: number;
	result_item_type: "Weapon" | "Armor";
	result_base: string;
	materials: {
		material_id: number;
		name: string;
		quantity: number;
	}[];
}

type SortDir = "asc" | "desc";

function getStoredUser(): UserSession | null {
	if (typeof window === "undefined") return null;
	const saved = localStorage.getItem("fm_user");
	if (!saved) return null;
	try {
		return JSON.parse(saved) as UserSession;
	} catch {
		localStorage.removeItem("fm_user");
		return null;
	}
}

function compareValues(a: unknown, b: unknown, dir: SortDir): number {
	const mult = dir === "asc" ? 1 : -1;
	if (typeof a === "number" && typeof b === "number") {
		return (a - b) * mult;
	}
	return String(a ?? "").localeCompare(String(b ?? "")) * mult;
}

export default function InventoryPage() {
	const [activeTab, setActiveTab] = useState<
		"items" | "runes" | "materials" | "crafting"
	>("items");
	const [user, setUser] = useState<UserSession | null>(() => getStoredUser());

	const [items, setItems] = useState<InventoryItem[]>([]);
	const [runes, setRunes] = useState<InventoryRune[]>([]);
	const [materials, setMaterials] = useState<InventoryMaterial[]>([]);
	const [recipes, setRecipes] = useState<CraftingRecipe[]>([]);

	// Item filters & sorting
	const [itemSearch, setItemSearch] = useState("");
	const [itemTypeFilter, setItemTypeFilter] = useState("");
	const [itemBaseFilter, setItemBaseFilter] = useState("");
	const [itemLevelFilter, setItemLevelFilter] = useState("");
	const [itemStatusFilter, setItemStatusFilter] = useState("");
	const [minDamageFilter, setMinDamageFilter] = useState("");
	const [minDefenseFilter, setMinDefenseFilter] = useState("");
	const [itemSortCol, setItemSortCol] = useState<string>("id");
	const [itemSortDir, setItemSortDir] = useState<SortDir>("desc");

	// Rune filters & sorting
	const [runeSearch, setRuneSearch] = useState("");
	const [runeApplyFilter, setRuneApplyFilter] = useState("");
	const [runeElementalFilter, setRuneElementalFilter] = useState("");
	const [runeSortCol, setRuneSortCol] = useState<string>("id");
	const [runeSortDir, setRuneSortDir] = useState<SortDir>("desc");

	// Materials sorting
	const [matSortCol, setMatSortCol] = useState<string>("name");
	const [matSortDir, setMatSortDir] = useState<SortDir>("asc");

	// Crafting filters & sorting
	const [recipeTypeFilter, setRecipeTypeFilter] = useState("");
	const [recipeSearch, setRecipeSearch] = useState("");
	const [onlyCraftable, setOnlyCraftable] = useState(false);
	const [recipeSortCol, setRecipeSortCol] = useState<string>("id");
	const [recipeSortDir, setRecipeSortDir] = useState<SortDir>("asc");

	// Listing & slotting inputs
	const [listPrices, setListPrices] = useState<Record<string, string>>({});
	const [materialListQty, setMaterialListQty] = useState<Record<number, string>>({});
	const [selectedRuneForItem, setSelectedRuneForItem] = useState<Record<number, string>>({});
	const [selectedItemForRune, setSelectedItemForRune] = useState<Record<number, string>>({});
	const [statusMsg, setStatusMsg] = useState("");
	const [errorMsg, setErrorMsg] = useState("");

	useEffect(() => {
		const uid = user?.uid;
		if (!uid) return;
		else {
			fetchInventoryData(uid);
		}
		fetchRecipes();
	}, [user?.uid]);

	async function fetchInventoryData(uid: number) {
		try {
			const [userRes, itemsRes, runesRes, matsRes] = await Promise.all([
				fetch(`${API_BASE}/users/${uid}`).catch(() => null),
				fetch(`${API_BASE}/users/${uid}/items`).catch(() => null),
				fetch(`${API_BASE}/users/${uid}/runes`).catch(() => null),
				fetch(`${API_BASE}/users/${uid}/materials`).catch(() => null),
			]);
			if (userRes && userRes.ok) {
				const freshUser: UserSession = await userRes.json();
				setUser(freshUser);
				localStorage.setItem("fm_user", JSON.stringify(freshUser));
			}
			if (itemsRes && itemsRes.ok) setItems(await itemsRes.json());
			if (runesRes && runesRes.ok) setRunes(await runesRes.json());
			if (matsRes && matsRes.ok) setMaterials(await matsRes.json());
		} catch {
			// Ignore network errors if backend is offline
		}
	}

	async function fetchRecipes() {
		try {
			const res = await fetch(`${API_BASE}/crafting/recipes`);
			if (res.ok) {
				setRecipes(await res.json());
			}
		} catch {
			// Ignore network errors if backend is offline
		}
	}

	function toggleSort(
		col: string,
		currentCol: string,
		currentDir: SortDir,
		setCol: (c: string) => void,
		setDir: (d: SortDir) => void
	) {
		if (currentCol === col) {
			setDir(currentDir === "asc" ? "desc" : "asc");
		} else {
			setCol(col);
			setDir("asc");
		}
	}

	function sortIndicator(col: string, currentCol: string, currentDir: SortDir) {
		if (col !== currentCol) return " ↕";
		return currentDir === "asc" ? " ▲" : " ▼";
	}

	const distinctBases = useMemo(
		() => Array.from(new Set(items.map((i) => i.base))).sort(),
		[items]
	);
	const distinctLevels = useMemo(
		() => Array.from(new Set(items.map((i) => i.level))).sort(),
		[items]
	);

	const filteredItems = useMemo(() => {
		const list = items.filter((item) => {
			if (
				itemSearch &&
				!item.name.toLowerCase().includes(itemSearch.toLowerCase())
			) {
				return false;
			}
			if (itemTypeFilter && item.item_type !== itemTypeFilter) return false;
			if (itemBaseFilter && item.base !== itemBaseFilter) return false;
			if (itemLevelFilter && item.level !== itemLevelFilter) return false;
			if (itemStatusFilter === "equipped" && !item.is_equipped) return false;
			if (itemStatusFilter === "listed" && !item.is_listed) return false;
			if (
				itemStatusFilter === "available" &&
				(item.is_equipped || item.is_listed)
			) {
				return false;
			}
			if (minDamageFilter !== "") {
				const maxDmg = Math.max(
					item.physical_damage ?? 0,
					item.magic_damage ?? 0
				);
				if (maxDmg < Number(minDamageFilter)) return false;
			}
			if (minDefenseFilter !== "") {
				if ((item.defense ?? 0) < Number(minDefenseFilter)) return false;
			}
			return true;
		});

		return [...list].sort((a, b) => {
			const statusStr = (i: InventoryItem) =>
				i.is_listed ? "Listed" : i.is_equipped ? "Equipped" : "In Bag";
			switch (itemSortCol) {
				case "id":
					return compareValues(a.id, b.id, itemSortDir);
				case "name":
					return compareValues(a.name, b.name, itemSortDir);
				case "item_type":
					return compareValues(a.item_type, b.item_type, itemSortDir);
				case "base":
					return compareValues(a.base, b.base, itemSortDir);
				case "level":
					return compareValues(a.level, b.level, itemSortDir);
				case "phys_def":
					return compareValues(
						a.item_type === "Weapon" ? (a.physical_damage ?? 0) : (a.defense ?? 0),
						b.item_type === "Weapon" ? (b.physical_damage ?? 0) : (b.defense ?? 0),
						itemSortDir
					);
				case "mag_mres":
					return compareValues(
						a.item_type === "Weapon"
							? (a.magic_damage ?? 0)
							: (a.magic_resist ?? 0),
						b.item_type === "Weapon"
							? (b.magic_damage ?? 0)
							: (b.magic_resist ?? 0),
						itemSortDir
					);
				case "speed":
					return compareValues(
						a.item_type === "Weapon" ? (a.speed ?? 0) : (a.movement_speed ?? 0),
						b.item_type === "Weapon" ? (b.speed ?? 0) : (b.movement_speed ?? 0),
						itemSortDir
					);
				case "sockets":
					return compareValues(
						a.total_sockets ?? 0,
						b.total_sockets ?? 0,
						itemSortDir
					);
				case "status":
					return compareValues(statusStr(a), statusStr(b), itemSortDir);
				default:
					return 0;
			}
		});
	}, [
		items,
		itemSearch,
		itemTypeFilter,
		itemBaseFilter,
		itemLevelFilter,
		itemStatusFilter,
		minDamageFilter,
		minDefenseFilter,
		itemSortCol,
		itemSortDir,
	]);

	const availableRunesByType = useMemo(() => {
		const weaponRunes = runes.filter(
			(r) => !r.is_listed && !r.is_slotted && r.apply_to === "weapon"
		);
		const armorRunes = runes.filter(
			(r) => !r.is_listed && !r.is_slotted && r.apply_to === "armor"
		);
		return { Weapon: weaponRunes, Armor: armorRunes };
	}, [runes]);

	const socketableItemsByType = useMemo(() => {
		const weapons = items.filter(
			(i) =>
				!i.is_listed &&
				i.item_type === "Weapon" &&
				(i.open_sockets ?? 0) > 0
		);
		const armors = items.filter(
			(i) =>
				!i.is_listed &&
				i.item_type === "Armor" &&
				(i.open_sockets ?? 0) > 0
		);
		return { weapon: weapons, armor: armors };
	}, [items]);

	const filteredRunes = useMemo(() => {
		const list = runes.filter((r) => {
			if (
				runeSearch &&
				!r.rune_name.toLowerCase().includes(runeSearch.toLowerCase())
			) {
				return false;
			}
			if (runeApplyFilter && r.apply_to !== runeApplyFilter) return false;
			if (runeElementalFilter === "yes" && !r.is_elemental) return false;
			if (runeElementalFilter === "no" && r.is_elemental) return false;
			return true;
		});

		return [...list].sort((a, b) => {
			const statusStr = (r: InventoryRune) =>
				r.is_listed ? "Listed" : r.is_slotted ? "Slotted" : "Available";
			switch (runeSortCol) {
				case "id":
					return compareValues(a.id, b.id, runeSortDir);
				case "rune_name":
					return compareValues(a.rune_name, b.rune_name, runeSortDir);
				case "description":
					return compareValues(a.description, b.description, runeSortDir);
				case "stat_to_modify":
					return compareValues(a.stat_to_modify, b.stat_to_modify, runeSortDir);
				case "apply_to":
					return compareValues(a.apply_to, b.apply_to, runeSortDir);
				case "status":
					return compareValues(statusStr(a), statusStr(b), runeSortDir);
				default:
					return 0;
			}
		});
	}, [
		runes,
		runeSearch,
		runeApplyFilter,
		runeElementalFilter,
		runeSortCol,
		runeSortDir,
	]);

	const sortedMaterials = useMemo(() => {
		return [...materials].sort((a, b) => {
			switch (matSortCol) {
				case "material_id":
					return compareValues(a.material_id, b.material_id, matSortDir);
				case "name":
					return compareValues(a.name, b.name, matSortDir);
				case "quantity":
					return compareValues(a.quantity, b.quantity, matSortDir);
				default:
					return 0;
			}
		});
	}, [materials, matSortCol, matSortDir]);

	const materialQtyMap = useMemo(() => {
		const map: Record<string, number> = {};
		for (const m of materials) {
			map[m.name] = m.quantity;
		}
		return map;
	}, [materials]);

	const filteredRecipes = useMemo(() => {
		const list = recipes.filter((r) => {
			if (recipeTypeFilter && r.result_item_type !== recipeTypeFilter) {
				return false;
			}
			if (
				recipeSearch &&
				!r.result_base.toLowerCase().includes(recipeSearch.toLowerCase())
			) {
				return false;
			}
			if (onlyCraftable) {
				const canCraft = r.materials.every(
					(req) => (materialQtyMap[req.name] ?? 0) >= req.quantity
				);
				if (!canCraft) return false;
			}
			return true;
		});

		return [...list].sort((a, b) => {
			switch (recipeSortCol) {
				case "id":
					return compareValues(a.id, b.id, recipeSortDir);
				case "result_item_type":
					return compareValues(
						a.result_item_type,
						b.result_item_type,
						recipeSortDir
					);
				case "result_base":
					return compareValues(a.result_base, b.result_base, recipeSortDir);
				default:
					return 0;
			}
		});
	}, [
		recipes,
		recipeTypeFilter,
		recipeSearch,
		onlyCraftable,
		materialQtyMap,
		recipeSortCol,
		recipeSortDir,
	]);

	async function handleListItem(itemId: number) {
		if (!user) return;
		const price = Number(listPrices[`item_${itemId}`]);
		if (!price || price <= 0) {
			setErrorMsg("Enter a valid positive price.");
			return;
		}
		setErrorMsg("");
		setStatusMsg("");
		try {
			const res = await fetch(`${API_BASE}/market/items`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					item_id: itemId,
					seller_id: user.uid,
					price,
				}),
			});
			if (!res.ok) throw new Error(`Failed to list item (${res.status})`);
			setStatusMsg(`Listed item #${itemId} for ${price} gold.`);
			fetchInventoryData(user.uid);
		} catch (err: unknown) {
			setErrorMsg(err instanceof Error ? err.message : "Error listing item.");
		}
	}

	async function handleToggleEquip(item: InventoryItem) {
		if (!user) return;
		setErrorMsg("");
		setStatusMsg("");
		try {
			const res = await fetch(`${API_BASE}/items/${item.id}/equip`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ is_equipped: !item.is_equipped }),
			});
			if (!res.ok) throw new Error(`Failed to update item (${res.status})`);
			setStatusMsg(
				`${!item.is_equipped ? "Equipped" : "Unequipped"} ${item.name}.`
			);
			fetchInventoryData(user.uid);
		} catch (err: unknown) {
			setErrorMsg(err instanceof Error ? err.message : "Error updating item.");
		}
	}

	async function handleListRune(runeId: number) {
		if (!user) return;
		const price = Number(listPrices[`rune_${runeId}`]);
		if (!price || price <= 0) {
			setErrorMsg("Enter a valid positive price.");
			return;
		}
		setErrorMsg("");
		setStatusMsg("");
		try {
			const res = await fetch(`${API_BASE}/market/runes`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					rune_id: runeId,
					seller_id: user.uid,
					price,
				}),
			});
			if (!res.ok) throw new Error(`Failed to list rune (${res.status})`);
			setStatusMsg(`Listed rune #${runeId} for ${price} gold.`);
			fetchInventoryData(user.uid);
		} catch (err: unknown) {
			setErrorMsg(err instanceof Error ? err.message : "Error listing rune.");
		}
	}

	async function handleListMaterial(materialId: number) {
		if (!user) return;
		const pricePerUnit = Number(listPrices[`mat_${materialId}`]);
		const quantity = Number(materialListQty[materialId]);
		if (!pricePerUnit || pricePerUnit <= 0 || !quantity || quantity <= 0) {
			setErrorMsg("Enter valid positive quantity and price per unit.");
			return;
		}
		setErrorMsg("");
		setStatusMsg("");
		try {
			const res = await fetch(`${API_BASE}/market/materials`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					material_id: materialId,
					seller_id: user.uid,
					price_per_unit: pricePerUnit,
					quantity,
				}),
			});
			if (!res.ok) throw new Error(`Failed to list material (${res.status})`);
			setStatusMsg(`Listed ${quantity}x material #${materialId}.`);
			fetchInventoryData(user.uid);
		} catch (err: unknown) {
			setErrorMsg(
				err instanceof Error ? err.message : "Error listing material."
			);
		}
	}

	async function handleCraft(recipeId: number) {
		if (!user) {
			setErrorMsg("Please log in on the Home page before crafting.");
			return;
		}
		setErrorMsg("");
		setStatusMsg("");
		try {
			const res = await fetch(`${API_BASE}/crafting/craft`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ user_id: user.uid, recipe_id: recipeId }),
			});
			if (!res.ok) {
				const errData = await res.json().catch(() => ({}));
				throw new Error(errData.detail || `Crafting failed (${res.status})`);
			}
			const crafted = await res.json();
			setStatusMsg(`Crafted: ${crafted.name || "New Item"}!`);
			fetchInventoryData(user.uid);
		} catch (err: unknown) {
			setErrorMsg(err instanceof Error ? err.message : "Error crafting item.");
		}
	}

	async function handleSlotRune(itemId: number, runeId: number) {
		if (!user) return;
		if (!itemId || !runeId) {
			setErrorMsg("Please select both a compatible item and rune to slot.");
			return;
		}
		setErrorMsg("");
		setStatusMsg("");
		try {
			const res = await fetch(`${API_BASE}/items/${itemId}/slot-rune`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ user_id: user.uid, rune_id: runeId }),
			});
			if (!res.ok) {
				const errData = await res.json().catch(() => ({}));
				throw new Error(errData.detail || `Failed to slot rune (${res.status})`);
			}
			const data = await res.json();
			setStatusMsg(
				`Slotted ${data.rune_name || `rune #${runeId}`} into ${data.item_name || `item #${itemId}`}.`
			);
			fetchInventoryData(user.uid);
		} catch (err: unknown) {
			setErrorMsg(err instanceof Error ? err.message : "Error slotting rune.");
		}
	}

	async function handleUnslotRune(runeId: number) {
		if (!user) return;
		setErrorMsg("");
		setStatusMsg("");
		try {
			const res = await fetch(`${API_BASE}/runes/${runeId}/unslot`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ user_id: user.uid }),
			});
			if (!res.ok) {
				const errData = await res.json().catch(() => ({}));
				throw new Error(
					errData.detail || `Failed to unslot rune (${res.status})`
				);
			}
			const data = await res.json();
			setStatusMsg(
				`Unslotted ${data.rune_name || `rune #${runeId}`}${data.item_name ? ` from ${data.item_name}` : ""}.`
			);
			fetchInventoryData(user.uid);
		} catch (err: unknown) {
			setErrorMsg(
				err instanceof Error ? err.message : "Error unslotting rune."
			);
		}
	}

	return (
		<div className="space-y-6">
			<div className="flex items-center justify-between">
				<h1 className="text-2xl font-bold">Inventory & Crafting</h1>
				{user ? (
					<div className="text-sm">
						User: <strong>{user.username}</strong> | Gold:{" "}
						<strong>{user.gold_balance}</strong>
					</div>
				) : (
					<div className="text-sm text-gray-600">
						Not logged in (log in on Home page to view your inventory)
					</div>
				)}
			</div>

			{/* Tabs */}
			<div className="flex border-b border-gray-300">
				{(["items", "runes", "materials", "crafting"] as const).map((tab) => (
					<button
						key={tab}
						type="button"
						onClick={() => {
							setActiveTab(tab);
							setStatusMsg("");
							setErrorMsg("");
						}}
						className={`px-4 py-2 text-sm capitalize border-b-2 ${
							activeTab === tab
								? "border-black font-bold"
								: "border-transparent text-gray-600"
						}`}
					>
						{tab}
					</button>
				))}
			</div>

			{statusMsg && <p className="text-sm text-green-700">{statusMsg}</p>}
			{errorMsg && <p className="text-sm text-red-700">{errorMsg}</p>}

			{/* Tab 1: Items */}
			{activeTab === "items" && (
				<div className="space-y-4">
					<div className="border border-gray-300 p-3 bg-gray-50 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
						<div>
							<label className="block mb-1">Search Name</label>
							<input
								type="text"
								value={itemSearch}
								onChange={(e) => setItemSearch(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
								placeholder="Item name..."
							/>
						</div>
						<div>
							<label className="block mb-1">Item Type</label>
							<select
								value={itemTypeFilter}
								onChange={(e) => setItemTypeFilter(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
							>
								<option value="">All Types</option>
								<option value="Weapon">Weapon</option>
								<option value="Armor">Armor</option>
							</select>
						</div>
						<div>
							<label className="block mb-1">Base</label>
							<select
								value={itemBaseFilter}
								onChange={(e) => setItemBaseFilter(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
							>
								<option value="">All Bases</option>
								{distinctBases.map((b) => (
									<option key={b} value={b}>
										{b}
									</option>
								))}
							</select>
						</div>
						<div>
							<label className="block mb-1">Level</label>
							<select
								value={itemLevelFilter}
								onChange={(e) => setItemLevelFilter(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
							>
								<option value="">All Levels</option>
								{distinctLevels.map((l) => (
									<option key={l} value={l}>
										{l}
									</option>
								))}
							</select>
						</div>
						<div>
							<label className="block mb-1">Status</label>
							<select
								value={itemStatusFilter}
								onChange={(e) => setItemStatusFilter(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
							>
								<option value="">All</option>
								<option value="available">Available</option>
								<option value="equipped">Equipped</option>
								<option value="listed">Listed on Market</option>
							</select>
						</div>
						<div>
							<label className="block mb-1">Min Damage</label>
							<input
								type="number"
								value={minDamageFilter}
								onChange={(e) => setMinDamageFilter(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
								placeholder="0"
							/>
						</div>
						<div>
							<label className="block mb-1">Min Defense</label>
							<input
								type="number"
								value={minDefenseFilter}
								onChange={(e) => setMinDefenseFilter(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
								placeholder="0"
							/>
						</div>
						<div className="flex items-end">
							<button
								type="button"
								onClick={() => {
									setItemSearch("");
									setItemTypeFilter("");
									setItemBaseFilter("");
									setItemLevelFilter("");
									setItemStatusFilter("");
									setMinDamageFilter("");
									setMinDefenseFilter("");
								}}
								className="border border-gray-400 px-3 py-1 bg-white hover:bg-gray-100"
							>
								Reset Filters
							</button>
						</div>
					</div>

					<table className="w-full border-collapse border border-gray-300 text-sm">
						<thead>
							<tr className="bg-gray-100 text-left select-none">
								{[
									["id", "ID"],
									["name", "Name"],
									["item_type", "Type"],
									["base", "Base"],
									["level", "Level"],
									["phys_def", "Phys Dmg / Def"],
									["mag_mres", "Mag Dmg / MRes"],
									["speed", "Speed"],
									["sockets", "Sockets"],
									["status", "Status"],
								].map(([col, label]) => (
									<th
										key={col}
										onClick={() =>
											toggleSort(
												col,
												itemSortCol,
												itemSortDir,
												setItemSortCol,
												setItemSortDir
											)
										}
										className="border border-gray-300 p-2 cursor-pointer hover:bg-gray-200"
									>
										{label}
										{sortIndicator(col, itemSortCol, itemSortDir)}
									</th>
								))}
								<th className="border border-gray-300 p-2">Actions</th>
							</tr>
						</thead>
						<tbody>
							{filteredItems.length === 0 ? (
								<tr>
									<td
										colSpan={11}
										className="border border-gray-300 p-4 text-center text-gray-500"
									>
										No items found.
									</td>
								</tr>
							) : (
								filteredItems.map((item) => {
									const totalSockets = item.total_sockets ?? 0;
									const openSockets = item.open_sockets ?? 0;
									const usedSockets = totalSockets - openSockets;
									const slottedRunes = (item.sockets ?? []).filter(
										(s) => s.rune_id !== null
									);
									const compatibleRunes =
										availableRunesByType[item.item_type] ?? [];

									return (
										<tr key={item.id}>
											<td className="border border-gray-300 p-2">{item.id}</td>
											<td className="border border-gray-300 p-2 font-medium">
												{item.name}
											</td>
											<td className="border border-gray-300 p-2">
												{item.item_type}
											</td>
											<td className="border border-gray-300 p-2">
												{item.base}
											</td>
											<td className="border border-gray-300 p-2">
												{item.level}
											</td>
											<td className="border border-gray-300 p-2">
												{item.item_type === "Weapon"
													? (item.physical_damage ?? 0)
													: (item.defense ?? 0)}
											</td>
											<td className="border border-gray-300 p-2">
												{item.item_type === "Weapon"
													? (item.magic_damage ?? 0)
													: (item.magic_resist ?? 0)}
											</td>
											<td className="border border-gray-300 p-2">
												{item.item_type === "Weapon"
													? (item.speed ?? 0)
													: (item.movement_speed ?? 0)}
											</td>
											<td className="border border-gray-300 p-2">
												<div className="space-y-1">
													<div>
														{usedSockets} / {totalSockets}
													</div>
													{slottedRunes.map((s) => (
														<div
															key={s.socket_index}
															className="flex items-center gap-1 text-xs"
														>
															<span>• {s.rune_name || `Rune #${s.rune_id}`}</span>
															{!item.is_listed && s.rune_id && (
																<button
																	type="button"
																	onClick={() => handleUnslotRune(s.rune_id!)}
																	className="border border-gray-400 px-1 bg-white hover:bg-gray-100"
																>
																	Unslot
																</button>
															)}
														</div>
													))}
													{!item.is_listed &&
														openSockets > 0 &&
														compatibleRunes.length > 0 && (
															<div className="flex items-center gap-1 pt-0.5">
																<select
																	value={selectedRuneForItem[item.id] || ""}
																	onChange={(e) =>
																		setSelectedRuneForItem({
																			...selectedRuneForItem,
																			[item.id]: e.target.value,
																		})
																	}
																	className="border border-gray-300 px-1 py-0.5 text-xs bg-white max-w-37.5"
																>
																	<option value="">Select rune...</option>
																	{compatibleRunes.map((r) => (
																		<option key={r.id} value={r.id}>
																			#{r.id} {r.rune_name}
																		</option>
																	))}
																</select>
																<button
																	type="button"
																	onClick={() =>
																		handleSlotRune(
																			item.id,
																			Number(selectedRuneForItem[item.id])
																		)
																	}
																	disabled={!selectedRuneForItem[item.id]}
																	className="border border-gray-400 px-1.5 py-0.5 text-xs bg-gray-100 hover:bg-gray-200 disabled:opacity-50"
																>
																	Slot
																</button>
															</div>
														)}
												</div>
											</td>
											<td className="border border-gray-300 p-2">
												{item.is_listed
													? "Listed"
													: item.is_equipped
														? "Equipped"
														: "In Bag"}
											</td>
											<td className="border border-gray-300 p-2 space-x-2">
												{!item.is_listed && (
													<>
														<button
															type="button"
															onClick={() => handleToggleEquip(item)}
															className="border border-gray-400 px-2 py-0.5 bg-gray-100 hover:bg-gray-200"
														>
															{item.is_equipped ? "Unequip" : "Equip"}
														</button>
														{!item.is_equipped && (
															<span className="inline-flex items-center gap-1">
																<input
																	type="number"
																	placeholder="Price"
																	value={listPrices[`item_${item.id}`] || ""}
																	onChange={(e) =>
																		setListPrices({
																			...listPrices,
																			[`item_${item.id}`]: e.target.value,
																		})
																	}
																	className="border border-gray-300 px-1 py-0.5 w-20"
																/>
																<button
																	type="button"
																	onClick={() => handleListItem(item.id)}
																	className="border border-gray-400 px-2 py-0.5 bg-gray-100 hover:bg-gray-200"
																>
																	List
																</button>
															</span>
														)}
													</>
												)}
											</td>
										</tr>
									);
								})
							)}
						</tbody>
					</table>
				</div>
			)}

			{/* Tab 2: Runes */}
			{activeTab === "runes" && (
				<div className="space-y-4">
					<div className="border border-gray-300 p-3 bg-gray-50 grid grid-cols-1 md:grid-cols-4 gap-3 text-sm">
						<div>
							<label className="block mb-1">Search Rune</label>
							<input
								type="text"
								value={runeSearch}
								onChange={(e) => setRuneSearch(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
								placeholder="Rune name..."
							/>
						</div>
						<div>
							<label className="block mb-1">Apply To</label>
							<select
								value={runeApplyFilter}
								onChange={(e) => setRuneApplyFilter(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
							>
								<option value="">All</option>
								<option value="weapon">Weapon</option>
								<option value="armor">Armor</option>
							</select>
						</div>
						<div>
							<label className="block mb-1">Elemental</label>
							<select
								value={runeElementalFilter}
								onChange={(e) => setRuneElementalFilter(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
							>
								<option value="">All</option>
								<option value="yes">Elemental Only</option>
								<option value="no">Non-Elemental Only</option>
							</select>
						</div>
					</div>

					<table className="w-full border-collapse border border-gray-300 text-sm">
						<thead>
							<tr className="bg-gray-100 text-left select-none">
								{[
									["id", "ID"],
									["rune_name", "Rune Name"],
									["description", "Description"],
									["stat_to_modify", "Stat"],
									["apply_to", "Apply To"],
									["status", "Status"],
								].map(([col, label]) => (
									<th
										key={col}
										onClick={() =>
											toggleSort(
												col,
												runeSortCol,
												runeSortDir,
												setRuneSortCol,
												setRuneSortDir
											)
										}
										className="border border-gray-300 p-2 cursor-pointer hover:bg-gray-200"
									>
										{label}
										{sortIndicator(col, runeSortCol, runeSortDir)}
									</th>
								))}
								<th className="border border-gray-300 p-2">Actions</th>
							</tr>
						</thead>
						<tbody>
							{filteredRunes.length === 0 ? (
								<tr>
									<td
										colSpan={7}
										className="border border-gray-300 p-4 text-center text-gray-500"
									>
										No runes found.
									</td>
								</tr>
							) : (
								filteredRunes.map((rune) => {
									const compatibleItems =
										socketableItemsByType[rune.apply_to] ?? [];
									return (
										<tr key={rune.id}>
											<td className="border border-gray-300 p-2">{rune.id}</td>
											<td className="border border-gray-300 p-2 font-medium">
												{rune.rune_name}
											</td>
											<td className="border border-gray-300 p-2">
												{rune.description}
											</td>
											<td className="border border-gray-300 p-2">
												{rune.stat_to_modify}
											</td>
											<td className="border border-gray-300 p-2">
												{rune.apply_to}
											</td>
											<td className="border border-gray-300 p-2">
												{rune.is_listed
													? "Listed"
													: rune.is_slotted
														? `Slotted${rune.slotted_item_name ? ` (#${rune.slotted_item_id} ${rune.slotted_item_name})` : ""}`
														: "Available"}
											</td>
											<td className="border border-gray-300 p-2">
												{!rune.is_listed && rune.is_slotted && (
													<button
														type="button"
														onClick={() => handleUnslotRune(rune.id)}
														className="border border-gray-400 px-2 py-0.5 bg-gray-100 hover:bg-gray-200"
													>
														Unslot
													</button>
												)}
												{!rune.is_listed && !rune.is_slotted && (
													<div className="flex flex-wrap items-center gap-2">
														{compatibleItems.length > 0 && (
															<span className="inline-flex items-center gap-1">
																<select
																	value={selectedItemForRune[rune.id] || ""}
																	onChange={(e) =>
																		setSelectedItemForRune({
																			...selectedItemForRune,
																			[rune.id]: e.target.value,
																		})
																	}
																	className="border border-gray-300 px-1 py-0.5 bg-white max-w-45"
																>
																	<option value="">Select item...</option>
																	{compatibleItems.map((it) => (
																		<option key={it.id} value={it.id}>
																			#{it.id} {it.name} ({it.open_sockets} open)
																		</option>
																	))}
																</select>
																<button
																	type="button"
																	onClick={() =>
																		handleSlotRune(
																			Number(selectedItemForRune[rune.id]),
																			rune.id
																		)
																	}
																	disabled={!selectedItemForRune[rune.id]}
																	className="border border-gray-400 px-2 py-0.5 bg-gray-100 hover:bg-gray-200 disabled:opacity-50"
																>
																	Slot
																</button>
															</span>
														)}
														<span className="inline-flex items-center gap-1">
															<input
																type="number"
																placeholder="Price"
																value={listPrices[`rune_${rune.id}`] || ""}
																onChange={(e) =>
																	setListPrices({
																		...listPrices,
																		[`rune_${rune.id}`]: e.target.value,
																	})
																}
																className="border border-gray-300 px-1 py-0.5 w-20"
															/>
															<button
																type="button"
																onClick={() => handleListRune(rune.id)}
																className="border border-gray-400 px-2 py-0.5 bg-gray-100 hover:bg-gray-200"
															>
																List
															</button>
														</span>
													</div>
												)}
											</td>
										</tr>
									);
								})
							)}
						</tbody>
					</table>
				</div>
			)}

			{/* Tab 3: Materials */}
			{activeTab === "materials" && (
				<table className="w-full border-collapse border border-gray-300 text-sm">
					<thead>
						<tr className="bg-gray-100 text-left select-none">
							{[
								["material_id", "Material ID"],
								["name", "Name"],
								["quantity", "Quantity Owned"],
							].map(([col, label]) => (
								<th
									key={col}
									onClick={() =>
										toggleSort(
											col,
											matSortCol,
											matSortDir,
											setMatSortCol,
											setMatSortDir
										)
									}
									className="border border-gray-300 p-2 cursor-pointer hover:bg-gray-200"
								>
									{label}
									{sortIndicator(col, matSortCol, matSortDir)}
								</th>
							))}
							<th className="border border-gray-300 p-2">List on Market</th>
						</tr>
					</thead>
					<tbody>
						{sortedMaterials.length === 0 ? (
							<tr>
								<td
									colSpan={4}
									className="border border-gray-300 p-4 text-center text-gray-500"
								>
									No materials found.
								</td>
							</tr>
						) : (
							sortedMaterials.map((mat) => (
								<tr key={mat.material_id}>
									<td className="border border-gray-300 p-2">
										{mat.material_id}
									</td>
									<td className="border border-gray-300 p-2 font-medium">
										{mat.name}
									</td>
									<td className="border border-gray-300 p-2">{mat.quantity}</td>
									<td className="border border-gray-300 p-2">
										<span className="inline-flex items-center gap-2">
											<input
												type="number"
												placeholder="Qty"
												value={materialListQty[mat.material_id] || ""}
												onChange={(e) =>
													setMaterialListQty({
														...materialListQty,
														[mat.material_id]: e.target.value,
													})
												}
												className="border border-gray-300 px-1 py-0.5 w-16"
											/>
											<input
												type="number"
												placeholder="Price/unit"
												value={listPrices[`mat_${mat.material_id}`] || ""}
												onChange={(e) =>
													setListPrices({
														...listPrices,
														[`mat_${mat.material_id}`]: e.target.value,
													})
												}
												className="border border-gray-300 px-1 py-0.5 w-24"
											/>
											<button
												type="button"
												onClick={() => handleListMaterial(mat.material_id)}
												className="border border-gray-400 px-2 py-0.5 bg-gray-100 hover:bg-gray-200"
											>
												List
											</button>
										</span>
									</td>
								</tr>
							))
						)}
					</tbody>
				</table>
			)}

			{/* Tab 4: Crafting */}
			{activeTab === "crafting" && (
				<div className="space-y-4">
					<div className="border border-gray-300 p-3 bg-gray-50 flex flex-wrap items-end gap-4 text-sm">
						<div>
							<label className="block mb-1">Item Type</label>
							<select
								value={recipeTypeFilter}
								onChange={(e) => setRecipeTypeFilter(e.target.value)}
								className="border border-gray-300 px-2 py-1 bg-white"
							>
								<option value="">All Types</option>
								<option value="Weapon">Weapon</option>
								<option value="Armor">Armor</option>
							</select>
						</div>
						<div>
							<label className="block mb-1">Search Base</label>
							<input
								type="text"
								value={recipeSearch}
								onChange={(e) => setRecipeSearch(e.target.value)}
								className="border border-gray-300 px-2 py-1 bg-white"
								placeholder="e.g. Sword, Staff..."
							/>
						</div>
						<label className="flex items-center gap-2 pb-1">
							<input
								type="checkbox"
								checked={onlyCraftable}
								onChange={(e) => setOnlyCraftable(e.target.checked)}
							/>
							Only show craftable recipes
						</label>
					</div>

					<table className="w-full border-collapse border border-gray-300 text-sm">
						<thead>
							<tr className="bg-gray-100 text-left select-none">
								{[
									["id", "Recipe ID"],
									["result_item_type", "Item Type"],
									["result_base", "Result Base"],
								].map(([col, label]) => (
									<th
										key={col}
										onClick={() =>
											toggleSort(
												col,
												recipeSortCol,
												recipeSortDir,
												setRecipeSortCol,
												setRecipeSortDir
											)
										}
										className="border border-gray-300 p-2 cursor-pointer hover:bg-gray-200"
									>
										{label}
										{sortIndicator(col, recipeSortCol, recipeSortDir)}
									</th>
								))}
								<th className="border border-gray-300 p-2">
									Required Materials (Owned / Needed)
								</th>
								<th className="border border-gray-300 p-2">Action</th>
							</tr>
						</thead>
						<tbody>
							{filteredRecipes.length === 0 ? (
								<tr>
									<td
										colSpan={5}
										className="border border-gray-300 p-4 text-center text-gray-500"
									>
										No crafting recipes found.
									</td>
								</tr>
							) : (
								filteredRecipes.map((recipe) => {
									const canCraft = recipe.materials.every(
										(req) => (materialQtyMap[req.name] ?? 0) >= req.quantity
									);
									return (
										<tr key={recipe.id}>
											<td className="border border-gray-300 p-2">
												{recipe.id}
											</td>
											<td className="border border-gray-300 p-2">
												{recipe.result_item_type}
											</td>
											<td className="border border-gray-300 p-2 font-medium">
												{recipe.result_base}
											</td>
											<td className="border border-gray-300 p-2">
												{recipe.materials
													.map(
														(m) =>
															`${m.name} (${materialQtyMap[m.name] ?? 0}/${m.quantity})`
													)
													.join(", ")}
											</td>
											<td className="border border-gray-300 p-2">
												<button
													type="button"
													onClick={() => handleCraft(recipe.id)}
													disabled={!canCraft}
													className="border border-gray-400 px-3 py-1 bg-gray-100 hover:bg-gray-200 disabled:opacity-50"
												>
													Craft
												</button>
											</td>
										</tr>
									);
								})
							)}
						</tbody>
					</table>
				</div>
			)}
		</div>
	);
}
