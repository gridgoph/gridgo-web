"use client";
import {
  Award,
  Boxes,
  Vault,
  CircleHelp,
  FileDiff,
  Kanban,
  LayoutGrid,
  ListTodo,
  Sun,
  CalendarCheck,
  Calculator,
  Gift,
  SwatchBook,
  FastForward,
  Tags,
  TestTubes,
  TicketPercent,
  UserRoundMinus,
  UserRoundPlus,
} from "lucide-react";

import {
  useCallback,
  useEffect,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useOrderDesks } from "@/components/order-controls/useOrderDesks";
import { usePathname, useRouter } from "next/navigation";
import { useClerk, useUser } from "@clerk/nextjs";
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  BadgeCheck,
  LayoutTemplate,
  BadgePercent,
  BookText,
  Landmark,
  Sparkles,
  Stamp,
  Signature,
  UserLock,
  Banknote,
  BanknoteArrowDown,
  Building2,
  FileClock,
  FileUser,
  Shuffle,
  Bike,
  BookOpen,
  CalendarDays,
  CalendarClock,
  CalendarRange,
  ChevronRight,
  ChevronsUpDown,
  CircleUser,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  Coins,
  GalleryHorizontal,
  GalleryHorizontalEnd,
  Gauge,
  HandCoins,
  Handshake,
  HeartHandshake,
  Inbox,
  LayoutDashboard,
  Library,
  ListChecks,
  LogOut,
  MapPinned,
  Megaphone,
  MessageSquare,
  MessageSquareHeart,
  MessageSquareWarning,
  MessagesSquare,
  Package,
  PackageCheck,
  PackageSearch,
  Images,
  QrCode,
  Shapes,
  ReceiptText,
  Route,
  Scale,
  Trophy,
  ScrollText,
  Settings,
  Share2,
  Zap,
  ScanFace,
  ArrowRightLeft,
  ShieldCheck,
  Siren,
  SlidersHorizontal,
  Store,
  Contact,
  Truck,
  UserRoundCheck,
  UsersRound,
  UserSearch,
  Users,
  Wallet,
  WalletCards,
  TimerOff,
  Warehouse,
  IdCard,
  Smartphone,
  type LucideIcon,
} from "lucide-react";

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Logo } from "@/components/ui/Logo";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { WithTooltip } from "@/components/ui/icon-button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { InboxBell } from "@/components/shell/InboxBell";
import {
  groupHasActivePage,
  initialGroupOpen,
  isActiveHref,
  readGroupOpenState,
  readRailOpen,
  writeGroupOpen,
  writeRailOpen,
  type GroupOpenState,
} from "@/components/shell/rail-state";
import {
  TestOperationsBanner,
  TestOperationsPartialNotice,
  TestOperationsUnavailable,
} from "@/components/shell/TestOperations";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { HeaderJobSearch } from "@/components/shell/HeaderJobSearch";
import { ShopStatusPill } from "@/components/shell/ShopStatusPill";
import { navigationHeld } from "@/lib/leave-guard";
import { onForbidden } from "@/lib/api/client";
import { TestOperationsProvider, useTestOperations } from "@/lib/auth/test-operations";
import { useShopAccess, type ShopAccess } from "@/lib/auth/shop-access";
import { shopRoleLabel } from "@/lib/shop-team";
import { ShopOwnerOnly } from "@/components/shop-team/ShopOwnerOnly";
import { endWorkerTurn, WorkerBar } from "@/components/shop-device/WorkerBar";
import { useShopDevice } from "@/components/shop-device/useShopDevice";
import { TEST_OPERATIONS_FORBIDDEN } from "@/lib/review-data";
import { useDesignPreview, usePreviewShop } from "@/lib/auth/design-preview";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useShellNavPath } from "@/lib/board-search";
import { TeamProvider } from "@/components/shop-messages/TeamProvider";
import { LiveProvider } from "@/lib/live/LiveProvider";
import { syncWebPush } from "@/lib/pwa/webPush";
import { NavCountsProvider, useNavCounts } from "@/lib/live/useNavCounts";
import { notificationHref } from "@/lib/live/notificationHref";
import {
  clerkProfileEmail,
  clerkProfileImageUrl,
  clerkProfileName,
  displayInitials,
} from "@/lib/auth/clerk-profile";
import type { Role } from "@/lib/api/types";
import {
  contextTitleForPath,
  navGroupsForRole,
  navItemForPath,
  navSectionsForRole,
  testOperationsAllowsPath,
  shopStaffAllowsPath,
  SHOP_STAFF_HOME,
  type NavScope,
  type NavCountKey,
  type NavGroup,
  type NavIconKey,
  type NavItem,
} from "@/lib/nav";
import {
  compactCount,
  countedName,
  groupCount,
  groupCountPhrase,
  groupNeedsAttention,
  itemCount,
  itemCountPhrase,
  itemNeedsAttention,
  showOpenGroupTotal,
} from "@/lib/nav-counts";
import { portalRolesFromMemberships } from "@/lib/auth/portal-access";
import { homeForRole, roleLabel } from "@/lib/routes";
import { cn } from "@/lib/utils";

const NAV_ICONS: Record<NavIconKey, LucideIcon> = {
  dashboard: Gauge,
  board: Kanban,
  jobs: Package,
  catalogue: BookOpen,
  schedule: CalendarDays,
  capacity: ClipboardCheck,
  payouts: Wallet,
  overview: LayoutDashboard,
  qa: ClipboardList,
  payments: QrCode,
  "shop-code": QrCode,
  "shop-photos": Images,
  "preview-products": Shapes,
  approvals: UserRoundCheck,
  matching: UserSearch,
  recovery: AlertTriangle,
  dispatch: Truck,
  riders: Bike,
  "rider-reviews": FileUser,
  "handoff-reminders": Handshake,
  rankings: Trophy,
  stickers: Stamp,
  lapses: TimerOff,
  performance: Activity,
  escalations: Siren,
  claims: Scale,
  settings: Settings,
  express: Zap,
  audit: ScrollText,
  verification: ShieldCheck,
  "shop-verification": ScanFace,
  "shop-money": ArrowRightLeft,
  roles: Users,
  zones: MapPinned,
  credits: Coins,
  finance: Banknote,
  pricing: BadgePercent,
  planning: CalendarRange,
  seasons: CalendarClock,
  broadcast: Megaphone,
  chat: MessageSquare,
  reports: MessageSquareWarning,
  "order-chats": MessagesSquare,
  "account-deletion": UserRoundMinus,
  tracker: ListChecks,
  "big-orders": Boxes,
  "held-payments": Vault,
  refunds: BanknoteArrowDown,
  organizations: Building2,
  "partner-organizations": HeartHandshake,
  retention: FileClock,
  dropouts: Shuffle,
  products: PackageSearch,
  hub: Warehouse,
  staff: IdCard,
  "listing-reviews": BadgeCheck,
  "product-setup": LayoutTemplate,
  "colour-price-checks": SwatchBook,
  "price-changes": Tags,
  "file-replacements": FileDiff,
  "featured-prints": GalleryHorizontal,
  vouchers: TicketPercent,
  promotions: Gift,
  "home-promos": GalleryHorizontalEnd,
  "founding-testers": Award,
  referrals: Share2,
  "play-testers": CalendarCheck,
  "early-access": UserRoundPlus,
  cash: WalletCards,
  legal: BookText,
  acceptances: Signature,
  privacy: UserLock,
  surveys: MessageSquareHeart,
  invoices: ReceiptText,
  "finished-work": PackageCheck,
  "shop-hours": Clock3,
  quotes: Calculator,
  "sample-batches": TestTubes,
  team: UsersRound,
  today: Sun,
  "my-shop": LayoutGrid,
  "group-todo": ListTodo,
  "group-shop": Store,
  "group-money": HandCoins,
  "group-queue": Inbox,
  "group-field": Route,
  "group-system": SlidersHorizontal,
  "group-people": Contact,
  "group-catalog": Library,
  "group-legal": Landmark,
  "group-marketing": Sparkles,
  "group-express": FastForward,
};

/** The rows a group draws; `railHidden` pages are reached from their section's page. */
/**
 * The header's page title: a breadcrumb back to the rail page on nested
 * workspaces, else the plain title. One copy for every role so the supplier
 * and staff headers cannot drift apart.
 */
function HeaderTitle({
  title,
  parentItem,
  className,
}: {
  title: string;
  parentItem: NavItem | null;
  className?: string;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center">
      {parentItem ? (
        <>
          <h1 className="sr-only">{title}</h1>
          <Breadcrumb className="min-w-0">
            <BreadcrumbList>
              <BreadcrumbItem>
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <BreadcrumbLink
                        render={<Link href={parentItem.href} />}
                        aria-label={`Back to ${parentItem.label}`}
                      />
                    }
                  >
                    {parentItem.label}
                  </TooltipTrigger>
                  <TooltipContent>{`Back to ${parentItem.label}`}</TooltipContent>
                </Tooltip>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
              <BreadcrumbItem>
                <BreadcrumbPage className="text-h3 text-text-primary truncate">
                  {title}
                </BreadcrumbPage>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        </>
      ) : (
        // Plain concatenation, not cn(): tailwind-merge reads text-h3 as a colour.
        <h1 className={`${className ?? "text-h3"} text-text-primary m-0 truncate`}>{title}</h1>
      )}
    </div>
  );
}

function railItems(group: NavGroup): readonly NavItem[] {
  return group.items.filter((item) => !item.railHidden);
}

/** Each count source this rail shows, once — read once for the whole rail. */
function railCountSources(role: Role, scope: NavScope): NavCountKey[] {
  const sources = new Set<NavCountKey>();
  for (const group of navGroupsForRole(role, scope)) {
    for (const item of group.items) if (item.count) sources.add(item.count);
  }
  return [...sources];
}

/** Icon-rail cell: a 44×44 target centred in the 60px column. */
const ICON_CELL =
  "group-data-[collapsible=icon]:size-11! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0!";

/**
 * The selected page: `--rail-active` text and icon, medium weight, on the
 * accent wash — never a bar or fill. That is ink on the light rail (yellow on
 * the light wash measured 1.16:1) and the action yellow on the dark rail.
 */
const ACTIVE_PAGE =
  "text-[var(--rail-active)] hover:text-[var(--rail-active)] data-active:font-medium data-active:text-[var(--rail-active)]";

/** Supplier rail prototype styling: solid ink pill on the active parent/top row, warm soft yellow tint on the active sub-row. */
const SUPPLIER_ACTIVE_PARENT =
  "rounded-md bg-primary text-primary-foreground hover:bg-primary hover:text-primary-foreground data-active:bg-primary data-active:text-primary-foreground dark:bg-canvas dark:text-foreground dark:hover:bg-canvas dark:hover:text-foreground dark:data-active:bg-canvas dark:data-active:text-foreground";

const SUPPLIER_ACTIVE_SUB =
  "rounded-md bg-action-yellow/30 text-text-primary hover:bg-action-yellow/30 hover:text-text-primary data-active:bg-action-yellow/30 data-active:text-text-primary data-active:font-medium dark:bg-action-yellow/18 dark:hover:bg-action-yellow/18 dark:data-active:bg-action-yellow/18";

/** Operational settings are Super Admin only. */
function settingsHrefForRole(role: Role): "/admin/settings" | null {
  if (role === "super_admin") return "/admin/settings";
  return null;
}

function AccountAvatar({
  name,
  imageUrl,
}: {
  name: string | undefined;
  imageUrl?: string;
}) {
  return (
    <Avatar aria-hidden>
      {imageUrl ? <AvatarImage src={imageUrl} alt="" /> : null}
      <AvatarFallback
        className="bg-foreground text-background text-caption"
        style={{ fontFamily: "var(--font-bold)" }}
      >
        {displayInitials(name)}
      </AvatarFallback>
    </Avatar>
  );
}

/** Footer identity is the Clerk person; the menu still owns GRIDGO settings and sign-out. */
/**
 * The line under the account name. A shop's Staff reads their shop and role,
 * so a shared counter computer says whose login is open; an Owner's own
 * account keeps the plain workspace name it always had.
 */
function workspaceLabel(role: Role, access: ShopAccess): string {
  if (role === "supplier" && access.staff && access.shop) {
    return `${access.shop.name} · ${shopRoleLabel(access.shop.role)}`;
  }
  return roleLabel(role);
}

function NavUser({ role }: { role: Role }) {
  const { user, memberships, signOut } = useAuth();
  const shopAccess = useShopAccess();
  const { user: clerkUser } = useUser();
  const { openUserProfile } = useClerk();
  const { state } = useSidebar();
  const settingsHref = settingsHrefForRole(role);
  const switchableRoles = portalRolesFromMemberships(memberships ?? []).filter(
    (candidate) => candidate !== role,
  );
  // On a shared shop PC the footer is the person at the keyboard, never the
  // account the PC is signed in with, and it offers nothing of that account.
  const worker = shopAccess.worker ?? null;
  const fallbackName = user?.name?.trim() || "Account";
  const name = worker ? worker.name : clerkProfileName(clerkUser, fallbackName);
  const email = worker ? "" : clerkProfileEmail(clerkUser, user?.email?.trim() ?? "");
  const imageUrl = worker ? undefined : clerkProfileImageUrl(clerkUser);
  const collapsed = state === "collapsed";

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                data-slot="account-menu"
                className="data-open:bg-sidebar-accent data-open:text-sidebar-accent-foreground group-data-[collapsible=icon]:size-11! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0!"
                aria-label={name}
              />
            }
          >
            <AccountAvatar name={name} imageUrl={imageUrl} />
            <div className="grid min-w-0 flex-1 text-left leading-tight group-data-[collapsible=icon]:hidden">
              <span className="truncate" style={{ fontFamily: "var(--font-medium)" }}>
                {name}
              </span>
              <span className="text-muted-foreground truncate text-xs">
                {workspaceLabel(role, shopAccess)}
              </span>
            </div>
            <ChevronsUpDown className="ml-auto group-data-[collapsible=icon]:hidden" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="min-w-56"
            align="end"
            side={collapsed ? "left" : "bottom"}
            sideOffset={4}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="p-0 font-normal text-foreground">
                <div className="flex items-center gap-2 px-1 py-1.5 text-left text-sm">
                  <AccountAvatar name={name} imageUrl={imageUrl} />
                  <div className="grid min-w-0 flex-1 text-left leading-tight">
                    <span
                      className="truncate"
                      style={{ fontFamily: "var(--font-medium)" }}
                    >
                      {name}
                    </span>
                    {email ? (
                      <span className="text-muted-foreground truncate text-xs">
                        {email}
                      </span>
                    ) : null}
                  </div>
                </div>
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            {worker ? (
              <DropdownMenuGroup>
                <DropdownMenuItem
                  className="min-h-11"
                  onClick={() => void endWorkerTurn("switch")}
                >
                  <ArrowLeftRight aria-hidden />
                  Switch person
                </DropdownMenuItem>
              </DropdownMenuGroup>
            ) : (
              <DropdownMenuGroup>
                <DropdownMenuItem className="min-h-11" onClick={() => openUserProfile()}>
                  <CircleUser aria-hidden />
                  Manage account
                </DropdownMenuItem>
              </DropdownMenuGroup>
            )}
            {settingsHref && !worker ? (
              <DropdownMenuGroup>
                <DropdownMenuItem
                  render={<Link href={settingsHref} />}
                  className="min-h-11"
                >
                  <Settings aria-hidden />
                  Settings
                </DropdownMenuItem>
              </DropdownMenuGroup>
            ) : null}
            {role === "supplier" && !worker ? (
              <DropdownMenuGroup>
                <DropdownMenuItem
                  render={<Link href="/supplier/phone-app" />}
                  className="min-h-11"
                >
                  <Smartphone aria-hidden />
                  Phone app
                </DropdownMenuItem>
              </DropdownMenuGroup>
            ) : null}
            {switchableRoles.length > 0 && !worker ? (
              <DropdownMenuGroup>
                {switchableRoles.map((nextRole) => (
                  <DropdownMenuItem
                    key={nextRole}
                    render={<Link href={homeForRole(nextRole)} />}
                    className="min-h-11"
                  >
                    <ArrowLeftRight aria-hidden />
                    Open {roleLabel(nextRole)}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem className="min-h-11" onClick={() => void signOut()}>
                <LogOut aria-hidden />
                {worker ? "Sign out of this PC" : "Log out"}
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

type Props = {
  role: Role;
  /** A test operations login (`RoleGate`, from `/auth/me/ops`). */
  testOperations?: boolean;
  children: ReactNode;
};

/**
 * A count sitting right after its row's label — never pushed to the far edge,
 * where it read as belonging to the chevron rather than the page.
 *
 * - filled yellow: work that blocks an order until this desk moves it
 * - filled monochrome: any other count
 * - outlined: an open group's total, so it reads as "the sum of what is
 *   below" rather than a second copy of one row's number — and only when it
 *   sums two or more rows (`showOpenGroupTotal`)
 *
 * It is absent, not zero, when nothing is waiting. The number is decorative;
 * the row's `aria-label` carries the count in words ("Orders, 3 need action"). Type and colour sit on
 * plain spans rather than a merged primitive (see AGENTS.md, Design tokens).
 */
function NavCountBadge({
  count,
  attention,
  total,
}: {
  count: number;
  attention: boolean;
  total?: "open" | "closed";
}) {
  if (!count) return null;
  const outlined = total === "open";
  return (
    <span
      aria-hidden
      data-slot="nav-count"
      data-tone={outlined ? "total" : attention ? "attention" : "quiet"}
      className={cn(
        "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-pill px-1.5 tabular-nums group-data-[collapsible=icon]:hidden",
        outlined
          ? "text-sidebar-foreground/70 ring-1 ring-sidebar-foreground/30 ring-inset"
          : attention
            ? "bg-[var(--color-action-yellow)] text-[var(--color-action-yellow-on)]"
            : "bg-sidebar-foreground/12 text-sidebar-foreground",
      )}
    >
      <span className="text-caption" style={{ fontFamily: "var(--font-medium)" }}>
        {compactCount(count)}
      </span>
    </span>
  );
}

/**
 * The icon rail's version: a small number on the corner of the icon, ringed
 * in the rail colour so it reads as sitting on top of the glyph.
 */
function RailCountBubble({ count, attention }: { count: number; attention: boolean }) {
  if (!count) return null;
  return (
    <span
      aria-hidden
      data-slot="rail-count"
      data-tone={attention ? "attention" : "quiet"}
      className={cn(
        "pointer-events-none absolute top-0.5 right-0.5 hidden h-4 min-w-4 items-center justify-center rounded-pill px-1 tabular-nums ring-2 ring-sidebar group-data-[collapsible=icon]:flex",
        attention
          ? "bg-[var(--color-action-yellow)] text-[var(--color-action-yellow-on)]"
          : "bg-sidebar-foreground text-sidebar",
      )}
    >
      <span className="text-nav" style={{ fontFamily: "var(--font-bold)" }}>
        {compactCount(count)}
      </span>
    </span>
  );
}

function RailNavItem({
  item,
  pathname,
  onNavigate,
  supplier = false,
}: {
  item: NavItem;
  pathname: string;
  onNavigate: () => void;
  supplier?: boolean;
}) {
  const active = isActiveHref(pathname, item.href);
  const Icon = NAV_ICONS[item.icon];
  const counts = useNavCounts();
  const count = itemCount(item, counts);
  const attention = itemNeedsAttention(item, counts);
  const phrase = itemCountPhrase(item, counts);
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        render={<Link href={item.href} />}
        isActive={active}
        tooltip={countedName(item.label, phrase)}
        // The number is drawn, not read; the name says it in words.
        aria-label={phrase ? countedName(item.label, phrase) : undefined}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(
          "relative",
          ICON_CELL,
          supplier
            ? active
              ? SUPPLIER_ACTIVE_PARENT
              : "rounded-md"
            : active && ACTIVE_PAGE,
        )}
      >
        <Icon strokeWidth={active ? 2.25 : 1.75} aria-hidden />
        <span
          className="min-w-0 truncate group-data-[collapsible=icon]:hidden"
          style={supplier ? { fontFamily: "var(--font-bold)" } : undefined}
        >
          {item.label}
        </span>
        <NavCountBadge count={count} attention={attention} />
        <RailCountBubble count={count} attention={attention} />
      </SidebarMenuButton>
      {!item.ready ? <SidebarMenuBadge>Soon</SidebarMenuBadge> : null}
    </SidebarMenuItem>
  );
}

function RailNavSubItem({
  item,
  pathname,
  onNavigate,
  supplier = false,
}: {
  item: NavItem;
  pathname: string;
  onNavigate: () => void;
  supplier?: boolean;
}) {
  const active = isActiveHref(pathname, item.href);
  const counts = useNavCounts();
  const phrase = itemCountPhrase(item, counts);
  // Avoid downloading the chart library on every visit to a To do page.
  // Only warm that route when the person points at it or reaches it by keyboard.
  const [intent, setIntent] = useState(false);
  const deferCharts = item.id === "supplier-performance" && !intent;
  return (
    <SidebarMenuSubItem>
      <SidebarMenuSubButton
        render={
          <Link
            href={item.href}
            prefetch={deferCharts ? false : undefined}
            onMouseEnter={deferCharts ? () => setIntent(true) : undefined}
            onFocus={deferCharts ? () => setIntent(true) : undefined}
          />
        }
        isActive={active}
        aria-label={phrase ? countedName(item.label, phrase) : undefined}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        className={cn(
          "min-h-11",
          supplier
            ? active
              ? SUPPLIER_ACTIVE_SUB
              : "text-text-secondary hover:text-text-primary rounded-md"
            : active && ACTIVE_PAGE,
        )}
      >
        <span
          className="min-w-0 truncate"
          style={supplier && active ? { fontFamily: "var(--font-bold)" } : undefined}
        >
          {item.label}
        </span>
        <NavCountBadge
          count={itemCount(item, counts)}
          attention={itemNeedsAttention(item, counts)}
        />
      </SidebarMenuSubButton>
      {!item.ready ? (
        <SidebarMenuBadge className="top-1/2! -translate-y-1/2">Soon</SidebarMenuBadge>
      ) : null}
    </SidebarMenuSubItem>
  );
}

/**
 * A labeled group on the expanded rail: icon + name + total + chevron, folding
 * its pages under a thin guide line. Closed with the current page inside, the
 * parent keeps the accent wash so the person still sees where they are, and
 * the group's total stays beside its name so folding never hides work.
 */
function RailNavParent({
  group,
  pathname,
  open,
  onOpenChange,
  onNavigate,
  supplier = false,
}: {
  group: NavGroup;
  pathname: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: () => void;
  supplier?: boolean;
}) {
  const Icon = NAV_ICONS[group.icon ?? "overview"];
  const counts = useNavCounts();
  const holdsCurrentPage = groupHasActivePage(group, pathname);
  const phrase = groupCountPhrase(group, counts);
  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      render={<SidebarMenuItem data-nav-group={group.id} />}
    >
      <CollapsibleTrigger
        render={
          <SidebarMenuButton
            isActive={supplier ? holdsCurrentPage : holdsCurrentPage && !open}
            className={
              supplier
                ? holdsCurrentPage
                  ? SUPPLIER_ACTIVE_PARENT
                  : "rounded-md"
                : undefined
            }
          />
        }
        aria-label={phrase ? countedName(group.label ?? "", phrase) : undefined}
      >
        <Icon strokeWidth={supplier && holdsCurrentPage ? 2.25 : 1.75} aria-hidden />
        <span
          className="min-w-0 truncate"
          style={supplier ? { fontFamily: "var(--font-bold)" } : undefined}
        >
          {group.label}
        </span>
        <NavCountBadge
          count={
            open && !showOpenGroupTotal(group, counts) ? 0 : groupCount(group, counts)
          }
          attention={groupNeedsAttention(group, counts)}
          total={open ? "open" : "closed"}
        />
        <ChevronRight
          aria-hidden
          className={cn(
            "ml-auto transition-transform duration-200 ease-out group-data-[panel-open]/menu-button:rotate-90 motion-reduce:transition-none",
            supplier && holdsCurrentPage
              ? "text-current opacity-80"
              : "text-sidebar-foreground/60",
          )}
        />
      </CollapsibleTrigger>
      <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-200 ease-out data-ending-style:h-0 data-starting-style:h-0 motion-reduce:transition-none">
        <SidebarMenuSub
          className={cn(
            "mt-0.5 gap-0.5",
            supplier && "mx-0 border-l-0 pr-0 pl-7",
          )}
        >
          {railItems(group).map((item) => (
            <RailNavSubItem
              key={item.id}
              item={item}
              pathname={pathname}
              onNavigate={onNavigate}
              supplier={supplier}
            />
          ))}
        </SidebarMenuSub>
      </CollapsibleContent>
    </Collapsible>
  );
}

/**
 * A labeled group on the icon rail: the parent's icon opens its pages in a
 * flyout beside the rail, so every page stays one click deep while folded.
 * The group's total rides on the icon; each page's own count is in the flyout.
 */
function RailNavFlyout({ group, pathname }: { group: NavGroup; pathname: string }) {
  const Icon = NAV_ICONS[group.icon ?? "overview"];
  const counts = useNavCounts();
  const holdsCurrentPage = groupHasActivePage(group, pathname);
  const label = group.label ?? "";
  const name = countedName(label, groupCountPhrase(group, counts));
  return (
    <SidebarMenuItem data-nav-group={group.id}>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <SidebarMenuButton
              isActive={holdsCurrentPage}
              tooltip={name}
              aria-label={name}
              className={cn(
                "relative",
                ICON_CELL,
                "data-popup-open:bg-sidebar-accent data-popup-open:text-sidebar-accent-foreground",
              )}
            />
          }
        >
          <Icon strokeWidth={holdsCurrentPage ? 2.25 : 1.75} aria-hidden />
          <RailCountBubble
            count={groupCount(group, counts)}
            attention={groupNeedsAttention(group, counts)}
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="right"
          align="start"
          sideOffset={10}
          className="min-w-56"
        >
          <DropdownMenuGroup>
            <DropdownMenuLabel>{label}</DropdownMenuLabel>
            {railItems(group).map((item) => {
              const active = isActiveHref(pathname, item.href);
              const ItemIcon = NAV_ICONS[item.icon];
              const phrase = itemCountPhrase(item, counts);
              return (
                <DropdownMenuItem
                  key={item.id}
                  render={<Link href={item.href} />}
                  aria-label={phrase ? countedName(item.label, phrase) : undefined}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "min-h-11",
                    active &&
                      "bg-accent text-[var(--rail-active)] focus:text-[var(--rail-active)]",
                  )}
                >
                  <ItemIcon strokeWidth={active ? 2.25 : 1.75} aria-hidden />
                  <span className="min-w-0 truncate">{item.label}</span>
                  <FlyoutCount item={item} />
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </SidebarMenuItem>
  );
}

/** The flyout sits outside the sidebar, so its pill uses popover colours. */
function FlyoutCount({ item }: { item: NavItem }) {
  const counts = useNavCounts();
  const count = itemCount(item, counts);
  if (!count) return null;
  return (
    <span
      aria-hidden
      data-slot="nav-count"
      data-tone={itemNeedsAttention(item, counts) ? "attention" : "quiet"}
      className={cn(
        "inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-pill px-1.5 tabular-nums",
        itemNeedsAttention(item, counts)
          ? "bg-[var(--color-action-yellow)] text-[var(--color-action-yellow-on)]"
          : "bg-foreground/12 text-foreground",
      )}
    >
      <span className="text-caption" style={{ fontFamily: "var(--font-medium)" }}>
        {compactCount(count)}
      </span>
    </span>
  );
}

function RailNavGroups({
  role,
  pathname,
  onNavigate,
}: {
  role: Role;
  pathname: string;
  onNavigate: () => void;
}) {
  const { state, isMobile } = useSidebar();
  // The mobile sheet is always the full rail, whatever the desktop fold says.
  const iconRail = state === "collapsed" && !isMobile;
  const testOperations = useTestOperations();
  const { staff: shopStaff, manager: shopManager } = useShopAccess();
  const orderDesks = useOrderDesks(role);
  const preview = useDesignPreview();
  const shop = usePreviewShop();
  const designPreview = preview === role && (role !== "supplier" || Boolean(shop));
  const sections = navSectionsForRole(role, { testOperations, shopStaff, shopManager, orderDesks, designPreview });
  const parents = navGroupsForRole(role, { testOperations, shopStaff, shopManager, designPreview }).filter(
    (group) => group.label,
  );

  const [openGroups, setOpenGroups] = useState<GroupOpenState>(() => {
    const remembered = readGroupOpenState();
    return Object.fromEntries(
      parents.map((group) => [group.id, initialGroupOpen(group, pathname, remembered)]),
    );
  });

  // Arriving on a page inside a closed group opens it. Adjusted during render
  // (not in an effect) so the new page never paints with its group folded.
  // This is not the person's choice, so it is not remembered.
  const [seenPathname, setSeenPathname] = useState(pathname);
  if (seenPathname !== pathname) {
    setSeenPathname(pathname);
    const holding = parents.find((group) => groupHasActivePage(group, pathname));
    if (holding && !openGroups[holding.id]) {
      setOpenGroups((prev) => ({ ...prev, [holding.id]: true }));
    }
  }

  const setGroupOpen = useCallback((groupId: string, open: boolean) => {
    setOpenGroups((prev) => ({ ...prev, [groupId]: open }));
    writeGroupOpen(groupId, open);
  }, []);

  return (
    <>
      {sections.map((section) => {
        const headingId = `rail-section-${section.label.toLowerCase() || "main"}`;
        return (
          <SidebarGroup
            key={section.label || section.groups[0]?.id}
            data-nav-section={section.label}
            // On the icon rail the headings are gone, so a hairline keeps the
            // sections apart without words.
            className="px-2 py-1 group-data-[collapsible=icon]:not-first:border-t group-data-[collapsible=icon]:not-first:border-sidebar-border"
            aria-labelledby={iconRail || !section.label ? undefined : headingId}
            role="group"
          >
            {/* sidebar-07's small muted heading. Not rendered on the icon rail,
                where it would be an invisible label with nothing to read. */}
            {iconRail || !section.label ? null : (
              <SidebarGroupLabel id={headingId} className="h-7">
                <span
                  className="text-caption text-sidebar-foreground/60"
                  style={{ fontFamily: "var(--font-medium)" }}
                >
                  {section.label}
                </span>
              </SidebarGroupLabel>
            )}
            <SidebarGroupContent>
              <SidebarMenu>
                {section.groups.map((group) => {
                  const supplier = role === "supplier";
                  if (!group.label) {
                    return railItems(group).map((item) => (
                      <RailNavItem
                        key={item.id}
                        item={item}
                        pathname={pathname}
                        onNavigate={onNavigate}
                        supplier={supplier}
                      />
                    ));
                  }
                  return iconRail ? (
                    <RailNavFlyout key={group.id} group={group} pathname={pathname} />
                  ) : (
                    <RailNavParent
                      key={group.id}
                      group={group}
                      pathname={pathname}
                      open={Boolean(openGroups[group.id])}
                      onOpenChange={(open) => setGroupOpen(group.id, open)}
                      onNavigate={onNavigate}
                      supplier={supplier}
                    />
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        );
      })}
    </>
  );
}

/**
 * Supplier-only footer links matching the shop redesign prototype: Help and
 * Get the phone app. Both land on `/supplier/phone-app` (allowed for Owner,
 * Manager and Staff, never Owner-only).
 */
function SupplierRailFooter({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate: () => void;
}) {
  const onPhoneApp = pathname === "/supplier/phone-app";
  return (
    <SidebarMenu data-slot="supplier-rail-footer">
      <SidebarMenuItem>
        <SidebarMenuButton
          render={<Link href="/supplier/phone-app#shop-help" />}
          tooltip="Help"
          onClick={onNavigate}
          className={cn("rounded-md", ICON_CELL)}
        >
          <CircleHelp strokeWidth={1.75} aria-hidden />
          <span
            className="min-w-0 truncate group-data-[collapsible=icon]:hidden"
            style={{ fontFamily: "var(--font-bold)" }}
          >
            Help
          </span>
        </SidebarMenuButton>
      </SidebarMenuItem>
      <SidebarMenuItem>
        <SidebarMenuButton
          render={<Link href="/supplier/phone-app" />}
          isActive={onPhoneApp}
          tooltip="Get the phone app"
          onClick={onNavigate}
          aria-current={onPhoneApp ? "page" : undefined}
          className={cn(
            "rounded-md",
            ICON_CELL,
            onPhoneApp && SUPPLIER_ACTIVE_PARENT,
          )}
        >
          <Smartphone strokeWidth={onPhoneApp ? 2.25 : 1.75} aria-hidden />
          <span
            className="min-w-0 truncate group-data-[collapsible=icon]:hidden"
            style={{ fontFamily: "var(--font-bold)" }}
          >
            Get the phone app
          </span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function PortalSidebar({ role }: Pick<Props, "role">) {
  const pathname = usePathname();
  // The page the rail marks: a job page opened from the Board marks Board.
  const navPath = useShellNavPath(pathname);
  const { setOpenMobile } = useSidebar();
  const closeMobile = () => setOpenMobile(false);
  const testOperations = useTestOperations();
  const shopAccess = useShopAccess();
  const preview = useDesignPreview();
  const countSources = railCountSources(role, {
    testOperations,
    shopStaff: shopAccess.staff,
    shopManager: shopAccess.manager,
  });
  const home = shopAccess.staff ? SHOP_STAFF_HOME : homeForRole(role);
  const isSupplier = role === "supplier";

  return (
    <Sidebar collapsible="icon">
      {/* ── Identity: the mark is the rail's home control, and all that survives
             collapse. There is no second toggle here — the header owns that. ── */}
      <SidebarHeader
        data-design-preview={preview || undefined}
        className={cn(
          "h-14 justify-center",
          (preview || !isSupplier) && "border-b border-sidebar-border",
        )}
      >
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              className={cn("[&_svg]:size-6", ICON_CELL)}
              render={<Link href={home} />}
              tooltip="GRIDGO home"
              onClick={closeMobile}
            >
              <span className="flex size-6 shrink-0 items-center justify-center">
                <Logo compact />
              </span>
              <div className="grid min-w-0 flex-1 text-left group-data-[collapsible=icon]:hidden">
                <span
                  className="text-body-lg truncate tracking-tight"
                  style={{ fontFamily: "var(--font-black)" }}
                >
                  {preview ? <>GRID<span className="gg-preview-go">GO</span></> : "GRIDGO"}
                </span>
                <span className="text-caption text-text-muted truncate">
                  {isSupplier ? "for shops" : workspaceLabel(role, shopAccess)}
                </span>
              </div>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent className="pt-1">
        {isSupplier ? (
          <div className="px-2 pt-1 pb-1">
            <ShopStatusPill onNavigate={closeMobile} />
          </div>
        ) : null}
        <nav aria-label="Primary navigation" className="flex min-h-0 flex-col gap-0">
          <NavCountsProvider sources={countSources} pathname={pathname}>
            <RailNavGroups role={role} pathname={navPath} onNavigate={closeMobile} />
          </NavCountsProvider>
        </nav>
      </SidebarContent>

      {/* The rule is the footer's own top edge, like the header's bottom edge,
          so it spans the rail wall to wall at every width and when folded. */}
      <SidebarFooter className="border-t border-sidebar-border">
        {isSupplier ? (
          <SupplierRailFooter pathname={pathname} onNavigate={closeMobile} />
        ) : null}
        <NavUser role={role} />
      </SidebarFooter>

      {/* Drag/click edge — the rail is how a collapsed sidebar comes back
          without hunting for a button. */}
      <SidebarRail />
    </Sidebar>
  );
}

/** The supplier header's round icon tile, shared by the theme switch and the bell. */
const SHOP_HEADER_ICON =
  "bg-surface-variant hover:bg-overlay-hover aria-expanded:bg-surface-high size-11 rounded-pill";

/**
 * The one navigation toggle, with the shared tooltip. Its accessible name
 * stays fixed; the tooltip says what a press does now.
 */
function RailToggle() {
  const { isMobile, open } = useSidebar();
  const hint = isMobile
    ? "Open the menu"
    : open
      ? "Fold the menu (Ctrl+B)"
      : "Unfold the menu (Ctrl+B)";
  return (
    <WithTooltip label={hint}>
      <SidebarTrigger aria-label="Toggle primary navigation" />
    </WithTooltip>
  );
}

export function AppShell({ role, testOperations = false, children }: Props) {
  const pathname = usePathname();
  const preview = useDesignPreview();
  // A shop's Staff opens only the work pages. Any other supplier address
  // says "Owner only" without mounting the page, so it never reads; the API
  // refuses those routes on its own (`403 shop_owner_required`).
  const { staff: shopStaff, manager: shopManager, worker } = useShopAccess();
  const previewShop = usePreviewShop();
  const staffLanding = shopStaff && pathname === "/supplier";
  const ownerOnly =
    shopStaff &&
    pathname.startsWith("/supplier") &&
    !shopStaffAllowsPath(pathname, shopManager, Boolean(previewShop));
  // A test operations login opens only the test desk's pages; anything else
  // in the tree says so instead of reading. A refusal on an allowed page
  // (`403 test_operations_forbidden`) adds one calm line for that page.
  const fenced =
    testOperations && pathname.startsWith("/ops") && !testOperationsAllowsPath(pathname);
  const [refusedOn, setRefusedOn] = useState<string | null>(null);
  useEffect(() => {
    if (!testOperations) return;
    return onForbidden((error) => {
      if (error.code === TEST_OPERATIONS_FORBIDDEN)
        setRefusedOn(window.location.pathname);
    });
  }, [testOperations]);
  // Folded or expanded is remembered per browser; Ctrl/Cmd+B, the header
  // toggle and the rail edge all go through here.
  const [railOpen, setRailOpen] = useState(readRailOpen);
  const onRailOpenChange = useCallback((open: boolean) => {
    setRailOpen(open);
    writeRailOpen(open);
  }, []);
  const router = useRouter();
  useEffect(() => {
    if (staffLanding) router.replace(SHOP_STAFF_HOME);
  }, [staffLanding, router]);
  // A job page opened from the Board keeps the Board as its parent.
  const navPath = useShellNavPath(pathname);
  const parentItem = navItemForPath(navPath, role, {
    shopStaff, shopManager,
    designPreview: preview === role && (role !== "supplier" || Boolean(previewShop)),
  });
  const previewPage = parentItem?.icon === "preview-products" || parentItem?.icon === "shop-code" || parentItem?.icon === "shop-photos" || parentItem?.id.endsWith("-paper-prices");
  const title = ownerOnly ? "Owner only" : previewPage && parentItem
    ? parentItem.title
    : contextTitleForPath(pathname, role);
  const isNested = Boolean(!ownerOnly && parentItem && pathname !== parentItem.href);

  // A shop's phone keeps its push subscription current with the API; this
  // never asks for permission (`src/lib/pwa/webPush.ts`).
  const { user: account } = useAuth();
  const accountId = account?.id ?? null;
  const isSupplier = role === "supplier";
  // A shared shop PC never registers the signed-in account's push: the API
  // refuses personal notification routes there, and they are not the worker's.
  const device = useShopDevice();
  const sharedDevice = device.shared || device.preparing || Boolean(worker);
  useEffect(() => {
    if (role === "supplier" && accountId && !sharedDevice) {
      void syncWebPush(accountId).catch(() => undefined);
    }
  }, [role, accountId, sharedDevice]);

  return (
    <TestOperationsProvider value={testOperations}>
      <LiveProvider
        role={role}
        disabled={sharedDevice}
        onOpenNotification={(notification) => {
          const href = notificationHref(role, notification);
          if (href && !navigationHeld(href)) router.push(href);
        }}
      >
        <TeamProvider messages={pathname === "/supplier/chat"}>
        <SidebarProvider
          data-design-preview={preview || undefined}
          open={railOpen}
          onOpenChange={onRailOpenChange}
          // The rail has to clear GRIDGO's 44x44 control floor. shadcn's 3rem
          // assumes a 32px button, which leaves the label clipped mid-word.
          style={{ "--sidebar-width-icon": "3.75rem" } as CSSProperties}
        >
          <PortalSidebar role={role} />

          <SidebarInset className="bg-canvas min-w-0">
            {isSupplier ? (
              <header className="sticky top-0 z-30 flex min-h-16 shrink-0 items-center gap-2 border-b border-outline-subtle bg-canvas py-2 pl-2 pr-3 md:px-4">
                <div className="flex items-center">
                  <RailToggle />
                </div>

                <HeaderTitle
                  title={title}
                  parentItem={isNested ? parentItem : null}
                  className="text-h3 md:text-h2 leading-tight"
                />

                <div className="flex shrink-0 items-center gap-1.5 md:gap-2">
                  {worker ? <WorkerBar worker={worker} /> : null}
                  <HeaderJobSearch />
                  {/* The bell's round tile, so the bar reads as search plus two quiet icons. */}
                  <ThemeToggle className={SHOP_HEADER_ICON} />
                  {sharedDevice ? null : <InboxBell role={role} />}
                </div>
              </header>
            ) : (
              <header className="sticky top-0 z-30 flex h-14 shrink-0 items-stretch gap-2 border-b border-outline bg-surface pl-1.5 pr-3">
                {/* The only navigation toggle in the shell. Tight left padding keeps
                  it next to the rail; the header has no second account control. */}
                <div className="flex items-center">
                  <RailToggle />
                </div>
                <Separator orientation="vertical" className="hidden sm:block" />

                <HeaderTitle title={title} parentItem={isNested ? parentItem : null} />
                <div className="flex items-center gap-1">
                  <ThemeToggle />
                  {sharedDevice ? null : <InboxBell role={role} />}
                </div>
              </header>
            )}

            {testOperations ? <TestOperationsBanner /> : null}

            <div id="main-content" className="flex-1 p-3 md:px-4 md:py-3">
              {staffLanding ? null : ownerOnly ? (
                <ShopOwnerOnly />
              ) : fenced ? (
                <TestOperationsUnavailable page={title} />
              ) : (
                <>
                  {testOperations && refusedOn === pathname ? (
                    <TestOperationsPartialNotice />
                  ) : null}
                  {children}
                </>
              )}
            </div>
          </SidebarInset>
        </SidebarProvider>
        </TeamProvider>
      </LiveProvider>
    </TestOperationsProvider>
  );
}
