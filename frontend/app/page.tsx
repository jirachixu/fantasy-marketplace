"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

interface UserSession {
	uid: number;
	username: string;
	gold_balance: number;
}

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

export default function HomePage() {
	const [mode, setMode] = useState<"login" | "register">("login");
	const [username, setUsername] = useState("");
	const [password, setPassword] = useState("");
	const [user, setUser] = useState<UserSession | null>(() => getStoredUser());
	const [message, setMessage] = useState("");
	const [error, setError] = useState("");

	useEffect(() => {
		const uid = user?.uid;
		if (!uid) return;
		let active = true;
		fetch(`${API_BASE}/users/${uid}`)
			.then((res) => (res.ok ? res.json() : null))
			.then((fresh: UserSession | null) => {
				if (active && fresh) {
					setUser(fresh);
					localStorage.setItem("fm_user", JSON.stringify(fresh));
				}
			})
			.catch(() => {});
		return () => {
			active = false;
		};
	}, [user?.uid]);

	async function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		setMessage("");
		setError("");

		if (!username.trim() || !password.trim()) {
			setError("Username and password are required.");
			return;
		}

		const endpoint = mode === "login" ? "/auth/login" : "/auth/register";
		try {
			const res = await fetch(`${API_BASE}${endpoint}`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ username: username.trim(), password }),
			});

			if (!res.ok) {
				const errData = await res.json().catch(() => ({}));
				throw new Error(errData.detail || `Request failed (${res.status})`);
			}

			const data: UserSession = await res.json();
			setUser(data);
			localStorage.setItem("fm_user", JSON.stringify(data));
			setMessage(
				mode === "login"
					? `Logged in as ${data.username}.`
					: `Account created and logged in as ${data.username}.`
			);
			setUsername("");
			setPassword("");
		} catch (err: unknown) {
			setError(
				err instanceof Error ? err.message : "Could not connect to backend API."
			);
		}
	}

	function handleLogout() {
		setUser(null);
		localStorage.removeItem("fm_user");
		setMessage("Logged out.");
		setError("");
	}

	return (
		<div className="space-y-6">
			<h1 className="text-2xl font-bold">Home</h1>

			{user ? (
				<div className="border border-gray-300 p-4 space-y-3 max-w-md">
					<h2 className="font-semibold text-lg">Current Session</h2>
					<div className="text-sm space-y-1">
						<p>
							<strong>User ID:</strong> {user.uid}
						</p>
						<p>
							<strong>Username:</strong> {user.username}
						</p>
						<p>
							<strong>Gold Balance:</strong> {user.gold_balance}
						</p>
					</div>
					<div className="flex gap-3 pt-2">
						<Link
							href="/inventory"
							className="border border-gray-400 px-3 py-1 text-sm bg-gray-100 hover:bg-gray-200"
						>
							Go to Inventory
						</Link>
						<Link
							href="/market"
							className="border border-gray-400 px-3 py-1 text-sm bg-gray-100 hover:bg-gray-200"
						>
							Go to Market
						</Link>
						<button
							type="button"
							onClick={handleLogout}
							className="border border-gray-400 px-3 py-1 text-sm hover:bg-gray-100"
						>
							Logout
						</button>
					</div>
				</div>
			) : (
				<div className="border border-gray-300 p-4 max-w-md space-y-4">
					<div className="flex border-b border-gray-300">
						<button
							type="button"
							onClick={() => {
								setMode("login");
								setError("");
								setMessage("");
							}}
							className={`px-4 py-2 text-sm font-medium border-b-2 ${
								mode === "login"
									? "border-black font-bold"
									: "border-transparent text-gray-600"
							}`}
						>
							Login
						</button>
						<button
							type="button"
							onClick={() => {
								setMode("register");
								setError("");
								setMessage("");
							}}
							className={`px-4 py-2 text-sm font-medium border-b-2 ${
								mode === "register"
									? "border-black font-bold"
									: "border-transparent text-gray-600"
							}`}
						>
							Create Account
						</button>
					</div>

					<form onSubmit={handleSubmit} className="space-y-3">
						<div>
							<label className="block text-sm mb-1">Username</label>
							<input
								type="text"
								value={username}
								onChange={(e) => setUsername(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full text-sm"
								placeholder="Enter username"
							/>
						</div>
						<div>
							<label className="block text-sm mb-1">Password</label>
							<input
								type="password"
								value={password}
								onChange={(e) => setPassword(e.target.value)}
								className="border border-gray-300 px-2 py-1 w-full text-sm"
								placeholder="Enter password"
							/>
						</div>
						<button
							type="submit"
							className="border border-gray-400 px-4 py-1.5 text-sm bg-gray-100 hover:bg-gray-200"
						>
							{mode === "login" ? "Login" : "Create Account"}
						</button>
					</form>
				</div>
			)}

			{message && <p className="text-sm text-green-700">{message}</p>}
			{error && <p className="text-sm text-red-700">{error}</p>}
		</div>
	);
}
