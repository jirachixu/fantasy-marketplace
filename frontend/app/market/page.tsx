"use client";

import { useEffect, useMemo, useState } from "react";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

interface UserSession {
	uid: number;
	username: string;
	gold_balance: number;
}

interface ItemListing {
	id: number;
	item_id: number;
	seller_id: number;
	seller_username?: string;
	item_name: string;
	item_type: "Weapon" | "Armor";
	base: string;
	level: string;
	physical_damage?: number;
	magic_damage?: number;
	speed?: number;
	defense?: number;
	magic_resist?: number;
	tags?: string[];
	price: number;
	status: "active" | "sold" | "cancelled";
	listed_at: string;
}

interface RuneListing {
	id: number;
	rune_id: number;
	seller_id: number;
	seller_username?: string;
	rune_name: string;
	description: string;
	stat_to_modify: string;
	multiplier: number;
	apply_to: "weapon" | "armor";
	is_elemental: boolean;
	price: number;
	status: "active" | "sold" | "cancelled";
	listed_at: string;
}

interface MaterialListing {
	id: number;
	material_id: number;
	seller_id: number;
	seller_username?: string;
	material_name: string;
	price_per_unit: number;
	quantity: number;
	status: "active" | "sold" | "cancelled";
	listed_at: string;
}

interface FilterOptions {
	item_types: string[];
	bases: string[];
	levels: string[];
	tags: string[];
	materials: string[];
	rune_stats: string[];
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

export default function MarketPage() {
	const [activeTab, setActiveTab] = useState<"items" | "runes" | "materials">("items");
	const [user, setUser] = useState<UserSession | null>(() => getStoredUser());

	const [itemListings, setItemListings] = useState<ItemListing[]>([]);
	const [runeListings, setRuneListings] = useState<RuneListing[]>([]);
	const [materialListings, setMaterialListings] = useState<MaterialListing[]>([]);
	const [options, setOptions] = useState<FilterOptions>({
		item_types: ["Weapon", "Armor"],
		bases: [],
		levels: [],
		tags: [],
		materials: [],
		rune_stats: [],
	});

	// Item Market Filters & Sorting
	const [itemSearch, setItemSearch] = useState("");
	const [itemSellerSearch, setItemSellerSearch] = useState("");
	const [itemType, setItemType] = useState("");
	const [itemBase, setItemBase] = useState("");
	const [itemLevel, setItemLevel] = useState("");
	const [itemTag, setItemTag] = useState("");
	const [itemMinPrice, setItemMinPrice] = useState("");
	const [itemMaxPrice, setItemMaxPrice] = useState("");
	const [itemMinDamage, setItemMinDamage] = useState("");
	const [itemMinDefense, setItemMinDefense] = useState("");
	const [itemStatus, setItemStatus] = useState("active");
	const [itemSortCol, setItemSortCol] = useState<string>("id");
	const [itemSortDir, setItemSortDir] = useState<SortDir>("desc");

	// Rune Market Filters & Sorting
	const [runeSearch, setRuneSearch] = useState("");
	const [runeSellerSearch, setRuneSellerSearch] = useState("");
	const [runeApplyTo, setRuneApplyTo] = useState("");
	const [runeStat, setRuneStat] = useState("");
	const [runeElemental, setRuneElemental] = useState("");
	const [runeMinPrice, setRuneMinPrice] = useState("");
	const [runeMaxPrice, setRuneMaxPrice] = useState("");
	const [runeStatus, setRuneStatus] = useState("active");
	const [runeSortCol, setRuneSortCol] = useState<string>("id");
	const [runeSortDir, setRuneSortDir] = useState<SortDir>("desc");

	// Material Market Filters & Sorting
	const [matName, setMatName] = useState("");
	const [matSellerSearch, setMatSellerSearch] = useState("");
	const [matMinPrice, setMatMinPrice] = useState("");
	const [matMaxPrice, setMatMaxPrice] = useState("");
	const [matMinQty, setMatMinQty] = useState("");
	const [matStatus, setMatStatus] = useState("active");
	const [matSortCol, setMatSortCol] = useState<string>("id");
	const [matSortDir, setMatSortDir] = useState<SortDir>("desc");

	// Inline price edit inputs for seller's own listings
	const [editPrices, setEditPrices] = useState<Record<string, string>>({});
	const [statusMsg, setStatusMsg] = useState("");
	const [errorMsg, setErrorMsg] = useState("");

	useEffect(() => {
		fetchFilterOptions();
		fetchAllMarkets();
		const uid = user?.uid;
		if (uid) {
			refreshUser(uid);
		}
	}, [user?.uid]);

	async function refreshUser(uid: number) {
		try {
			const res = await fetch(`${API_BASE}/users/${uid}`);
			if (res.ok) {
				const fresh: UserSession = await res.json();
				setUser(fresh);
				localStorage.setItem("fm_user", JSON.stringify(fresh));
			}
		} catch {
			// Ignore network errors if backend is offline
		}
	}

	async function fetchFilterOptions() {
		try {
			const res = await fetch(`${API_BASE}/market/options`);
			if (res.ok) {
				const data = await res.json();
				setOptions((prev) => ({ ...prev, ...data }));
			}
		} catch {
			// Fallback to derived options from listings
		}
	}

	async function fetchAllMarkets() {
		try {
			const [iRes, rRes, mRes] = await Promise.all([
				fetch(`${API_BASE}/market/items`).catch(() => null),
				fetch(`${API_BASE}/market/runes`).catch(() => null),
				fetch(`${API_BASE}/market/materials`).catch(() => null),
			]);
			if (iRes && iRes.ok) setItemListings(await iRes.json());
			if (rRes && rRes.ok) setRuneListings(await rRes.json());
			if (mRes && mRes.ok) setMaterialListings(await mRes.json());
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

	const availableBases = useMemo(() => {
		if (options.bases.length > 0) return options.bases;
		return Array.from(new Set(itemListings.map((l) => l.base))).sort();
	}, [options.bases, itemListings]);

	const availableLevels = useMemo(() => {
		if (options.levels.length > 0) return options.levels;
		return Array.from(new Set(itemListings.map((l) => l.level))).sort();
	}, [options.levels, itemListings]);

	const availableTags = useMemo(() => {
		if (options.tags.length > 0) return options.tags;
		const all = new Set<string>();
		itemListings.forEach((l) => l.tags?.forEach((t) => all.add(t)));
		return Array.from(all).sort();
	}, [options.tags, itemListings]);

	const availableRuneStats = useMemo(() => {
		if (options.rune_stats.length > 0) return options.rune_stats;
		return Array.from(
			new Set(runeListings.map((r) => r.stat_to_modify))
		).sort();
	}, [options.rune_stats, runeListings]);

	const availableMaterials = useMemo(() => {
		if (options.materials.length > 0) return options.materials;
		return Array.from(
			new Set(materialListings.map((m) => m.material_name))
		).sort();
	}, [options.materials, materialListings]);

	// Filtered & Sorted lists
	const filteredItemListings = useMemo(() => {
		const list = itemListings.filter((l) => {
			if (itemStatus && l.status !== itemStatus) return false;
			if (
				itemSearch &&
				!l.item_name.toLowerCase().includes(itemSearch.toLowerCase())
			) {
				return false;
			}
			if (itemSellerSearch) {
				const sellerName = (l.seller_username || `User #${l.seller_id}`).toLowerCase();
				if (!sellerName.includes(itemSellerSearch.toLowerCase())) return false;
			}
			if (itemType && l.item_type !== itemType) return false;
			if (itemBase && l.base !== itemBase) return false;
			if (itemLevel && l.level !== itemLevel) return false;
			if (itemTag && !(l.tags || []).includes(itemTag)) return false;
			if (itemMinPrice !== "" && l.price < Number(itemMinPrice)) return false;
			if (itemMaxPrice !== "" && l.price > Number(itemMaxPrice)) return false;
			if (itemMinDamage !== "") {
				const dmg = Math.max(l.physical_damage ?? 0, l.magic_damage ?? 0);
				if (dmg < Number(itemMinDamage)) return false;
			}
			if (itemMinDefense !== "") {
				if ((l.defense ?? 0) < Number(itemMinDefense)) return false;
			}
			return true;
		});

		return [...list].sort((a, b) => {
			switch (itemSortCol) {
				case "id":
					return compareValues(a.id, b.id, itemSortDir);
				case "item_name":
					return compareValues(a.item_name, b.item_name, itemSortDir);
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
				case "seller":
					return compareValues(
						a.seller_username || `User #${a.seller_id}`,
						b.seller_username || `User #${b.seller_id}`,
						itemSortDir
					);
				case "price":
					return compareValues(a.price, b.price, itemSortDir);
				case "status":
					return compareValues(a.status, b.status, itemSortDir);
				default:
					return 0;
			}
		});
	}, [
		itemListings,
		itemStatus,
		itemSearch,
		itemSellerSearch,
		itemType,
		itemBase,
		itemLevel,
		itemTag,
		itemMinPrice,
		itemMaxPrice,
		itemMinDamage,
		itemMinDefense,
		itemSortCol,
		itemSortDir,
	]);

	const filteredRuneListings = useMemo(() => {
		const list = runeListings.filter((r) => {
			if (runeStatus && r.status !== runeStatus) return false;
			if (
				runeSearch &&
				!r.rune_name.toLowerCase().includes(runeSearch.toLowerCase())
			) {
				return false;
			}
			if (runeSellerSearch) {
				const sellerName = (r.seller_username || `User #${r.seller_id}`).toLowerCase();
				if (!sellerName.includes(runeSellerSearch.toLowerCase())) return false;
			}
			if (runeApplyTo && r.apply_to !== runeApplyTo) return false;
			if (runeStat && r.stat_to_modify !== runeStat) return false;
			if (runeElemental === "yes" && !r.is_elemental) return false;
			if (runeElemental === "no" && r.is_elemental) return false;
			if (runeMinPrice !== "" && r.price < Number(runeMinPrice)) return false;
			if (runeMaxPrice !== "" && r.price > Number(runeMaxPrice)) return false;
			return true;
		});

		return [...list].sort((a, b) => {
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
				case "seller":
					return compareValues(
						a.seller_username || `User #${a.seller_id}`,
						b.seller_username || `User #${b.seller_id}`,
						runeSortDir
					);
				case "price":
					return compareValues(a.price, b.price, runeSortDir);
				case "status":
					return compareValues(a.status, b.status, runeSortDir);
				default:
					return 0;
			}
		});
	}, [
		runeListings,
		runeStatus,
		runeSearch,
		runeSellerSearch,
		runeApplyTo,
		runeStat,
		runeElemental,
		runeMinPrice,
		runeMaxPrice,
		runeSortCol,
		runeSortDir,
	]);

	const filteredMaterialListings = useMemo(() => {
		const list = materialListings.filter((m) => {
			if (matStatus && m.status !== matStatus) return false;
			if (matName && m.material_name !== matName) return false;
			if (matSellerSearch) {
				const sellerName = (m.seller_username || `User #${m.seller_id}`).toLowerCase();
				if (!sellerName.includes(matSellerSearch.toLowerCase())) return false;
			}
			if (matMinPrice !== "" && m.price_per_unit < Number(matMinPrice)) {
				return false;
			}
			if (matMaxPrice !== "" && m.price_per_unit > Number(matMaxPrice)) {
				return false;
			}
			if (matMinQty !== "" && m.quantity < Number(matMinQty)) return false;
			return true;
		});

		return [...list].sort((a, b) => {
			switch (matSortCol) {
				case "id":
					return compareValues(a.id, b.id, matSortDir);
				case "material_name":
					return compareValues(a.material_name, b.material_name, matSortDir);
				case "quantity":
					return compareValues(a.quantity, b.quantity, matSortDir);
				case "price_per_unit":
					return compareValues(a.price_per_unit, b.price_per_unit, matSortDir);
				case "total_price":
					return compareValues(
						a.price_per_unit * a.quantity,
						b.price_per_unit * b.quantity,
						matSortDir
					);
				case "seller":
					return compareValues(
						a.seller_username || `User #${a.seller_id}`,
						b.seller_username || `User #${b.seller_id}`,
						matSortDir
					);
				case "status":
					return compareValues(a.status, b.status, matSortDir);
				default:
					return 0;
			}
		});
	}, [
		materialListings,
		matStatus,
		matName,
		matSellerSearch,
		matMinPrice,
		matMaxPrice,
		matMinQty,
		matSortCol,
		matSortDir,
	]);

	// Summary stats for the currently active tab
	const reportStats = useMemo(() => {
		const prices =
			activeTab === "items"
				? filteredItemListings.map((l) => l.price)
				: activeTab === "runes"
					? filteredRuneListings.map((l) => l.price)
					: filteredMaterialListings.map((l) => l.price_per_unit);

		if (prices.length === 0) {
			return { count: 0, avg: 0, min: 0, max: 0 };
		}
		const sum = prices.reduce((a, b) => a + b, 0);
		return {
			count: prices.length,
			avg: Math.round((sum / prices.length) * 100) / 100,
			min: Math.min(...prices),
			max: Math.max(...prices),
		};
	}, [
		activeTab,
		filteredItemListings,
		filteredRuneListings,
		filteredMaterialListings,
	]);

	async function handleBuy(
		marketType: "items" | "runes" | "materials",
		listingId: number
	) {
		if (!user) {
			setErrorMsg("Please log in on the Home page to buy listings.");
			return;
		}
		setErrorMsg("");
		setStatusMsg("");
		try {
			const res = await fetch(
				`${API_BASE}/market/${marketType}/${listingId}/buy`,
				{
					method: "POST",
					headers: { "Content-Type": "application/json" },
					body: JSON.stringify({ buyer_id: user.uid }),
				}
			);
			if (!res.ok) {
				const errData = await res.json().catch(() => ({}));
				throw new Error(errData.detail || `Purchase failed (${res.status})`);
			}
			const data = await res.json();
			if (typeof data.new_gold_balance === "number") {
				const updatedUser = {
					...user,
					gold_balance: data.new_gold_balance,
				};
				setUser(updatedUser);
				localStorage.setItem("fm_user", JSON.stringify(updatedUser));
			} else {
				refreshUser(user.uid);
			}
			setStatusMsg(`Purchased listing #${listingId}!`);
			fetchAllMarkets();
		} catch (err: unknown) {
			setErrorMsg(err instanceof Error ? err.message : "Purchase error.");
		}
	}

	async function handleUpdatePrice(
		marketType: "items" | "runes" | "materials",
		listingId: number
	) {
		const key = `${marketType}_${listingId}`;
		const newPrice = Number(editPrices[key]);
		if (!newPrice || newPrice <= 0) {
			setErrorMsg("Enter a valid positive price.");
			return;
		}
		setErrorMsg("");
		setStatusMsg("");
		try {
			const res = await fetch(`${API_BASE}/market/${marketType}/${listingId}`, {
				method: "PATCH",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ price: newPrice }),
			});
			if (!res.ok) throw new Error(`Failed to update price (${res.status})`);
			setStatusMsg(`Updated listing #${listingId} price to ${newPrice}.`);
			fetchAllMarkets();
		} catch (err: unknown) {
			setErrorMsg(err instanceof Error ? err.message : "Update error.");
		}
	}

	async function handleDeleteListing(
		marketType: "items" | "runes" | "materials",
		listingId: number
	) {
		setErrorMsg("");
		setStatusMsg("");
		try {
			const res = await fetch(`${API_BASE}/market/${marketType}/${listingId}`, {
				method: "DELETE",
			});
			if (!res.ok) throw new Error(`Failed to cancel listing (${res.status})`);
			setStatusMsg(`Cancelled/deleted listing #${listingId}.`);
			fetchAllMarkets();
		} catch (err: unknown) {
			setErrorMsg(err instanceof Error ? err.message : "Cancel error.");
		}
	}

	return (
		<div className="space-y-6">
			<div className="flex items-center justify-between">
				<h1 className="text-2xl font-bold">Marketplace</h1>
				{user ? (
					<div className="text-sm">
						User: <strong>{user.username}</strong> | Gold:{" "}
						<strong>{user.gold_balance}</strong>
					</div>
				) : (
					<div className="text-sm text-gray-600">
						Browsing as Guest (log in on Home page to buy or manage listings)
					</div>
				)}
			</div>

			{/* 3 Marketplace Tabs */}
			<div className="flex border-b border-gray-300">
				<button
					type="button"
					onClick={() => {
						setActiveTab("items");
						setStatusMsg("");
						setErrorMsg("");
					}}
					className={`px-4 py-2 text-sm border-b-2 ${
						activeTab === "items"
							? "border-black font-bold"
							: "border-transparent text-gray-600"
					}`}
				>
					Items Market
				</button>
				<button
					type="button"
					onClick={() => {
						setActiveTab("runes");
						setStatusMsg("");
						setErrorMsg("");
					}}
					className={`px-4 py-2 text-sm border-b-2 ${
						activeTab === "runes"
							? "border-black font-bold"
							: "border-transparent text-gray-600"
					}`}
				>
					Runes Market
				</button>
				<button
					type="button"
					onClick={() => {
						setActiveTab("materials");
						setStatusMsg("");
						setErrorMsg("");
					}}
					className={`px-4 py-2 text-sm border-b-2 ${
						activeTab === "materials"
							? "border-black font-bold"
							: "border-transparent text-gray-600"
					}`}
				>
					Materials Market
				</button>
			</div>

			{/* Summary Report Bar */}
			<div className="border border-gray-300 p-3 bg-gray-50 flex flex-wrap gap-6 text-sm">
				<div>
					<strong>Matching Listings:</strong> {reportStats.count}
				</div>
				<div>
					<strong>Average Price:</strong> {reportStats.avg} gold
				</div>
				<div>
					<strong>Min Price:</strong> {reportStats.min} gold
				</div>
				<div>
					<strong>Max Price:</strong> {reportStats.max} gold
				</div>
			</div>

			{statusMsg && <p className="text-sm text-green-700">{statusMsg}</p>}
			{errorMsg && <p className="text-sm text-red-700">{errorMsg}</p>}

			{/* Tab 1: Items Market */}
			{activeTab === "items" && (
				<div className="space-y-4">
					<div className="border border-gray-300 p-3 bg-gray-50 grid grid-cols-2 md:grid-cols-6 gap-3 text-sm">
						<div>
							<label className="block mb-1">Search Item</label>
							<input
								type="text"
								value={itemSearch}
								onChange={(e) => setItemSearch(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
								placeholder="Item name..."
							/>
						</div>
						<div>
							<label className="block mb-1">Seller Username</label>
							<input
								type="text"
								value={itemSellerSearch}
								onChange={(e) => setItemSellerSearch(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
								placeholder="e.g. user_1..."
							/>
						</div>
						<div>
							<label className="block mb-1">Item Type</label>
							<select
								value={itemType}
								onChange={(e) => setItemType(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
							>
								<option value="">All Types</option>
								{options.item_types.map((t) => (
									<option key={t} value={t}>
										{t}
									</option>
								))}
							</select>
						</div>
						<div>
							<label className="block mb-1">Base</label>
							<select
								value={itemBase}
								onChange={(e) => setItemBase(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
							>
								<option value="">All Bases</option>
								{availableBases.map((b) => (
									<option key={b} value={b}>
										{b}
									</option>
								))}
							</select>
						</div>
						<div>
							<label className="block mb-1">Level</label>
							<select
								value={itemLevel}
								onChange={(e) => setItemLevel(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
							>
								<option value="">All Levels</option>
								{availableLevels.map((l) => (
									<option key={l} value={l}>
										{l}
									</option>
								))}
							</select>
						</div>
						<div>
							<label className="block mb-1">Tag</label>
							<select
								value={itemTag}
								onChange={(e) => setItemTag(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
							>
								<option value="">All Tags</option>
								{availableTags.map((t) => (
									<option key={t} value={t}>
										{t}
									</option>
								))}
							</select>
						</div>
						<div>
							<label className="block mb-1">Min Price</label>
							<input
								type="number"
								value={itemMinPrice}
								onChange={(e) => setItemMinPrice(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
								placeholder="0"
							/>
						</div>
						<div>
							<label className="block mb-1">Max Price</label>
							<input
								type="number"
								value={itemMaxPrice}
								onChange={(e) => setItemMaxPrice(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
								placeholder="Any"
							/>
						</div>
						<div>
							<label className="block mb-1">Min Damage</label>
							<input
								type="number"
								value={itemMinDamage}
								onChange={(e) => setItemMinDamage(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
								placeholder="0"
							/>
						</div>
						<div>
							<label className="block mb-1">Min Defense</label>
							<input
								type="number"
								value={itemMinDefense}
								onChange={(e) => setItemMinDefense(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
								placeholder="0"
							/>
						</div>
						<div>
							<label className="block mb-1">Listing Status</label>
							<select
								value={itemStatus}
								onChange={(e) => setItemStatus(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
							>
								<option value="active">Active</option>
								<option value="sold">Sold</option>
								<option value="cancelled">Cancelled</option>
								<option value="">All Statuses</option>
							</select>
						</div>
					</div>

					<table className="w-full border-collapse border border-gray-300 text-sm">
						<thead>
							<tr className="bg-gray-100 text-left select-none">
								{[
									["id", "Listing ID"],
									["item_name", "Item"],
									["item_type", "Type"],
									["base", "Base"],
									["level", "Level"],
									["phys_def", "Phys Dmg / Def"],
									["mag_mres", "Mag Dmg / MRes"],
									["seller", "Seller"],
									["price", "Price"],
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
							{filteredItemListings.length === 0 ? (
								<tr>
									<td
										colSpan={11}
										className="border border-gray-300 p-4 text-center text-gray-500"
									>
										No item listings match the current filters.
									</td>
								</tr>
							) : (
								filteredItemListings.map((l) => (
									<tr key={l.id}>
										<td className="border border-gray-300 p-2">{l.id}</td>
										<td className="border border-gray-300 p-2 font-medium">
											{l.item_name}
										</td>
										<td className="border border-gray-300 p-2">
											{l.item_type}
										</td>
										<td className="border border-gray-300 p-2">{l.base}</td>
										<td className="border border-gray-300 p-2">{l.level}</td>
										<td className="border border-gray-300 p-2">
											{l.item_type === "Weapon"
												? (l.physical_damage ?? 0)
												: (l.defense ?? 0)}
										</td>
										<td className="border border-gray-300 p-2">
											{l.item_type === "Weapon"
												? (l.magic_damage ?? 0)
												: (l.magic_resist ?? 0)}
										</td>
										<td className="border border-gray-300 p-2">
											{l.seller_username || `User #${l.seller_id}`}
										</td>
										<td className="border border-gray-300 p-2">
											{l.price} gold
										</td>
										<td className="border border-gray-300 p-2">{l.status}</td>
										<td className="border border-gray-300 p-2 space-x-2">
											{l.status === "active" && (
												<>
													{user && user.uid === l.seller_id ? (
														<span className="inline-flex items-center gap-1">
															<input
																type="number"
																placeholder="New price"
																value={editPrices[`items_${l.id}`] || ""}
																onChange={(e) =>
																	setEditPrices({
																		...editPrices,
																		[`items_${l.id}`]: e.target.value,
																	})
																}
																className="border border-gray-300 px-1 py-0.5 w-20"
															/>
															<button
																type="button"
																onClick={() => handleUpdatePrice("items", l.id)}
																className="border border-gray-400 px-2 py-0.5 bg-gray-100 hover:bg-gray-200"
															>
																Update
															</button>
															<button
																type="button"
																onClick={() =>
																	handleDeleteListing("items", l.id)
																}
																className="border border-gray-400 px-2 py-0.5 bg-gray-100 hover:bg-gray-200"
															>
																Cancel
															</button>
														</span>
													) : (
														<button
															type="button"
															onClick={() => handleBuy("items", l.id)}
															className="border border-gray-400 px-3 py-0.5 bg-gray-100 hover:bg-gray-200"
														>
															Buy
														</button>
													)}
												</>
											)}
										</td>
									</tr>
								))
							)}
						</tbody>
					</table>
				</div>
			)}

			{/* Tab 2: Runes Market */}
			{activeTab === "runes" && (
				<div className="space-y-4">
					<div className="border border-gray-300 p-3 bg-gray-50 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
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
							<label className="block mb-1">Seller Username</label>
							<input
								type="text"
								value={runeSellerSearch}
								onChange={(e) => setRuneSellerSearch(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
								placeholder="e.g. user_1..."
							/>
						</div>
						<div>
							<label className="block mb-1">Apply To</label>
							<select
								value={runeApplyTo}
								onChange={(e) => setRuneApplyTo(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
							>
								<option value="">All</option>
								<option value="weapon">Weapon</option>
								<option value="armor">Armor</option>
							</select>
						</div>
						<div>
							<label className="block mb-1">Stat Modified</label>
							<select
								value={runeStat}
								onChange={(e) => setRuneStat(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
							>
								<option value="">All Stats</option>
								{availableRuneStats.map((s) => (
									<option key={s} value={s}>
										{s}
									</option>
								))}
							</select>
						</div>
						<div>
							<label className="block mb-1">Elemental</label>
							<select
								value={runeElemental}
								onChange={(e) => setRuneElemental(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
							>
								<option value="">All</option>
								<option value="yes">Elemental</option>
								<option value="no">Non-Elemental</option>
							</select>
						</div>
						<div>
							<label className="block mb-1">Min Price</label>
							<input
								type="number"
								value={runeMinPrice}
								onChange={(e) => setRuneMinPrice(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
								placeholder="0"
							/>
						</div>
						<div>
							<label className="block mb-1">Max Price</label>
							<input
								type="number"
								value={runeMaxPrice}
								onChange={(e) => setRuneMaxPrice(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
								placeholder="Any"
							/>
						</div>
						<div>
							<label className="block mb-1">Status</label>
							<select
								value={runeStatus}
								onChange={(e) => setRuneStatus(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
							>
								<option value="active">Active</option>
								<option value="sold">Sold</option>
								<option value="cancelled">Cancelled</option>
								<option value="">All Statuses</option>
							</select>
						</div>
					</div>

					<table className="w-full border-collapse border border-gray-300 text-sm">
						<thead>
							<tr className="bg-gray-100 text-left select-none">
								{[
									["id", "Listing ID"],
									["rune_name", "Rune Name"],
									["description", "Description"],
									["stat_to_modify", "Stat"],
									["apply_to", "Apply To"],
									["seller", "Seller"],
									["price", "Price"],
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
							{filteredRuneListings.length === 0 ? (
								<tr>
									<td
										colSpan={9}
										className="border border-gray-300 p-4 text-center text-gray-500"
									>
										No rune listings match the current filters.
									</td>
								</tr>
							) : (
								filteredRuneListings.map((r) => (
									<tr key={r.id}>
										<td className="border border-gray-300 p-2">{r.id}</td>
										<td className="border border-gray-300 p-2 font-medium">
											{r.rune_name}
										</td>
										<td className="border border-gray-300 p-2">
											{r.description}
										</td>
										<td className="border border-gray-300 p-2">
											{r.stat_to_modify}
										</td>
										<td className="border border-gray-300 p-2">{r.apply_to}</td>
										<td className="border border-gray-300 p-2">
											{r.seller_username || `User #${r.seller_id}`}
										</td>
										<td className="border border-gray-300 p-2">
											{r.price} gold
										</td>
										<td className="border border-gray-300 p-2">{r.status}</td>
										<td className="border border-gray-300 p-2 space-x-2">
											{r.status === "active" && (
												<>
													{user && user.uid === r.seller_id ? (
														<span className="inline-flex items-center gap-1">
															<input
																type="number"
																placeholder="New price"
																value={editPrices[`runes_${r.id}`] || ""}
																onChange={(e) =>
																	setEditPrices({
																		...editPrices,
																		[`runes_${r.id}`]: e.target.value,
																	})
																}
																className="border border-gray-300 px-1 py-0.5 w-20"
															/>
															<button
																type="button"
																onClick={() => handleUpdatePrice("runes", r.id)}
																className="border border-gray-400 px-2 py-0.5 bg-gray-100 hover:bg-gray-200"
															>
																Update
															</button>
															<button
																type="button"
																onClick={() =>
																	handleDeleteListing("runes", r.id)
																}
																className="border border-gray-400 px-2 py-0.5 bg-gray-100 hover:bg-gray-200"
															>
																Cancel
															</button>
														</span>
													) : (
														<button
															type="button"
															onClick={() => handleBuy("runes", r.id)}
															className="border border-gray-400 px-3 py-0.5 bg-gray-100 hover:bg-gray-200"
														>
															Buy
														</button>
													)}
												</>
											)}
										</td>
									</tr>
								))
							)}
						</tbody>
					</table>
				</div>
			)}

			{/* Tab 3: Materials Market */}
			{activeTab === "materials" && (
				<div className="space-y-4">
					<div className="border border-gray-300 p-3 bg-gray-50 grid grid-cols-2 md:grid-cols-6 gap-3 text-sm">
						<div>
							<label className="block mb-1">Material</label>
							<select
								value={matName}
								onChange={(e) => setMatName(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
							>
								<option value="">All Materials</option>
								{availableMaterials.map((m) => (
									<option key={m} value={m}>
										{m}
									</option>
								))}
							</select>
						</div>
						<div>
							<label className="block mb-1">Seller Username</label>
							<input
								type="text"
								value={matSellerSearch}
								onChange={(e) => setMatSellerSearch(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
								placeholder="e.g. user_1..."
							/>
						</div>
						<div>
							<label className="block mb-1">Min Price / Unit</label>
							<input
								type="number"
								value={matMinPrice}
								onChange={(e) => setMatMinPrice(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
								placeholder="0"
							/>
						</div>
						<div>
							<label className="block mb-1">Max Price / Unit</label>
							<input
								type="number"
								value={matMaxPrice}
								onChange={(e) => setMatMaxPrice(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
								placeholder="Any"
							/>
						</div>
						<div>
							<label className="block mb-1">Min Quantity</label>
							<input
								type="number"
								value={matMinQty}
								onChange={(e) => setMatMinQty(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
								placeholder="1"
							/>
						</div>
						<div>
							<label className="block mb-1">Status</label>
							<select
								value={matStatus}
								onChange={(e) => setMatStatus(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full bg-white"
							>
								<option value="active">Active</option>
								<option value="sold">Sold</option>
								<option value="cancelled">Cancelled</option>
								<option value="">All Statuses</option>
							</select>
						</div>
					</div>

					<table className="w-full border-collapse border border-gray-300 text-sm">
						<thead>
							<tr className="bg-gray-100 text-left select-none">
								{[
									["id", "Listing ID"],
									["material_name", "Material"],
									["quantity", "Quantity"],
									["price_per_unit", "Price / Unit"],
									["total_price", "Total Price"],
									["seller", "Seller"],
									["status", "Status"],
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
								<th className="border border-gray-300 p-2">Actions</th>
							</tr>
						</thead>
						<tbody>
							{filteredMaterialListings.length === 0 ? (
								<tr>
									<td
										colSpan={8}
										className="border border-gray-300 p-4 text-center text-gray-500"
									>
										No material listings match the current filters.
									</td>
								</tr>
							) : (
								filteredMaterialListings.map((m) => (
									<tr key={m.id}>
										<td className="border border-gray-300 p-2">{m.id}</td>
										<td className="border border-gray-300 p-2 font-medium">
											{m.material_name}
										</td>
										<td className="border border-gray-300 p-2">{m.quantity}</td>
										<td className="border border-gray-300 p-2">
											{m.price_per_unit} gold
										</td>
										<td className="border border-gray-300 p-2">
											{m.price_per_unit * m.quantity} gold
										</td>
										<td className="border border-gray-300 p-2">
											{m.seller_username || `User #${m.seller_id}`}
										</td>
										<td className="border border-gray-300 p-2">{m.status}</td>
										<td className="border border-gray-300 p-2 space-x-2">
											{m.status === "active" && (
												<>
													{user && user.uid === m.seller_id ? (
														<span className="inline-flex items-center gap-1">
															<input
																type="number"
																placeholder="New price/u"
																value={editPrices[`materials_${m.id}`] || ""}
																onChange={(e) =>
																	setEditPrices({
																		...editPrices,
																		[`materials_${m.id}`]: e.target.value,
																	})
																}
																className="border border-gray-300 px-1 py-0.5 w-24"
															/>
															<button
																type="button"
																onClick={() =>
																	handleUpdatePrice("materials", m.id)
																}
																className="border border-gray-400 px-2 py-0.5 bg-gray-100 hover:bg-gray-200"
															>
																Update
															</button>
															<button
																type="button"
																onClick={() =>
																	handleDeleteListing("materials", m.id)
																}
																className="border border-gray-400 px-2 py-0.5 bg-gray-100 hover:bg-gray-200"
															>
																Cancel
															</button>
														</span>
													) : (
														<button
															type="button"
															onClick={() => handleBuy("materials", m.id)}
															className="border border-gray-400 px-3 py-0.5 bg-gray-100 hover:bg-gray-200"
														>
															Buy
														</button>
													)}
												</>
											)}
										</td>
									</tr>
								))
							)}
						</tbody>
					</table>
				</div>
			)}
		</div>
	);
}
