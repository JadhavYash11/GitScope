"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  GitBranch,
  Network,
  FileCode2,
  History,
  GraduationCap,
  Settings,
  ArrowLeft,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "@/components/common/ThemeToggle";

interface SidebarProps {
  repoId: string;
  repoName?: string;
}

export function Sidebar({ repoId, repoName }: SidebarProps) {
  const pathname = usePathname();
  const base = `/repos/${repoId}`;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const navItems = [
    { label: "Overview", href: base, icon: LayoutDashboard },
    { label: "History", href: `${base}/history`, icon: GitBranch },
    { label: "Relationships", href: `${base}/relationships`, icon: Network },
    { label: "File Intelligence", href: `${base}/files`, icon: FileCode2 },
    { label: "Evolution Studio", href: `${base}/evolution`, icon: History },
    { label: "Learning Hub", href: `${base}/learning`, icon: GraduationCap },
  ];

  const navContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-border px-6">
        <Link
          href="/"
          className="font-serif text-[26px] font-normal leading-none tracking-[-0.02em] text-foreground transition-opacity hover:opacity-80"
        >
          GitScope
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border text-muted lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="border-b border-border px-6 py-4">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3 w-3" />
          All repositories
        </Link>
        <p className="mt-2 truncate font-serif text-xl font-normal text-foreground" title={repoName}>
          {repoName || `Repository #${repoId}`}
        </p>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto px-4 py-5" aria-label="Workspace navigation">
        {navItems.map((item) => {
          const isActive =
            item.href === base ? pathname === base : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "group relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[14px] transition-colors",
                isActive
                  ? "bg-surface-muted font-medium text-foreground"
                  : "text-muted hover:bg-surface-muted/60 hover:text-foreground"
              )}
            >
              {isActive && (
                <span className="absolute left-0 top-2.5 bottom-2.5 w-[2px] rounded-full bg-accent" />
              )}
              <Icon className={cn("h-4 w-4 stroke-[1.6]", isActive ? "text-accent" : "text-muted group-hover:text-foreground")} />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-border px-4 py-4">
        <Link
          href={`${base}/settings`}
          onClick={() => setMobileOpen(false)}
          className={cn(
            "flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[14px] transition-colors",
            pathname.startsWith(`${base}/settings`)
              ? "bg-surface-muted font-medium text-foreground"
              : "text-muted hover:bg-surface-muted/60 hover:text-foreground"
          )}
        >
          <Settings className="h-4 w-4 stroke-[1.6]" />
          <span>Settings</span>
        </Link>
        <p className="mt-3 px-3.5 text-[11px] tracking-wide text-muted/80">
          Deterministic · Local-first
        </p>
      </div>
    </div>
  );

  return (
    <>
      {/* Mobile top bar */}
      <div className="flex h-14 items-center justify-between border-b border-border bg-surface px-4 lg:hidden">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border text-foreground"
            aria-label="Open navigation"
          >
            <Menu className="h-4 w-4" />
          </button>
          <Link href="/" className="font-serif text-2xl font-normal tracking-[-0.02em]">
            GitScope
          </Link>
        </div>
        <ThemeToggle />
      </div>

      {/* Desktop persistent collapsible sidebar */}
      <aside
        className={cn(
          "hidden h-screen shrink-0 border-r border-border bg-surface transition-all duration-200 lg:flex lg:flex-col",
          collapsed ? "w-16" : "w-60"
        )}
      >
        {collapsed ? (
          <div className="flex h-full flex-col items-center py-4">
            <button
              type="button"
              onClick={() => setCollapsed(false)}
              className="mb-4 inline-flex h-9 w-9 items-center justify-center rounded-full border border-border text-muted transition hover:bg-surface-muted hover:text-foreground"
              title="Expand sidebar"
              aria-label="Expand sidebar"
            >
              <PanelLeftOpen className="h-4 w-4" />
            </button>
            <nav className="flex-1 space-y-2" aria-label="Workspace navigation">
              {navItems.map((item) => {
                const isActive =
                  item.href === base ? pathname === base : pathname.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={item.label}
                    aria-label={item.label}
                    className={cn(
                      "flex h-10 w-10 items-center justify-center rounded-xl transition-colors",
                      isActive
                        ? "bg-surface-muted text-accent"
                        : "text-muted hover:bg-surface-muted/60 hover:text-foreground"
                    )}
                  >
                    <Icon className="h-4 w-4 stroke-[1.6]" />
                  </Link>
                );
              })}
            </nav>
            <Link
              href={`${base}/settings`}
              title="Settings"
              aria-label="Settings"
              className="flex h-10 w-10 items-center justify-center rounded-xl text-muted transition hover:bg-surface-muted hover:text-foreground"
            >
              <Settings className="h-4 w-4 stroke-[1.6]" />
            </Link>
          </div>
        ) : (
          <div className="relative h-full">
            {navContent}
            <button
              type="button"
              onClick={() => setCollapsed(true)}
              className="absolute bottom-4 right-4 hidden h-7 w-7 items-center justify-center rounded-full border border-border text-muted transition hover:bg-surface-muted hover:text-foreground lg:inline-flex"
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
            >
              <PanelLeftClose className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 border-r border-border bg-surface shadow-xl">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
