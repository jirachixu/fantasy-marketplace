import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
	title: "Fantasy Marketplace",
	description: "CS348 Fantasy Marketplace Project",
};

export default function RootLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<html lang="en">
			<body className="min-h-screen flex flex-col bg-white text-black">
				<header className="border-b border-gray-300 px-6 py-3 flex items-center justify-between bg-gray-50">
					<div className="font-bold text-lg">Fantasy Marketplace</div>
					<nav className="flex gap-6 text-sm">
						<Link href="/" className="hover:underline">
							Home
						</Link>
						<Link href="/inventory" className="hover:underline">
							Inventory
						</Link>
						<Link href="/market" className="hover:underline">
							Market
						</Link>
					</nav>
				</header>
				<main className="flex-1 p-6 max-w-6xl w-full mx-auto">{children}</main>
			</body>
		</html>
	);
}
