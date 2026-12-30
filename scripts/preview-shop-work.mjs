// Run from the portal root. Requires Playwright (or PLAYWRIGHT_PATH pointing to
// its package) and Chromium. Everything, including the document, is intercepted.
// Baselines mount the ordinary shop pages.
import { createRequire } from "node:module";
import { mkdir, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

const { chromium } = createRequire(import.meta.url)(
  process.env.PLAYWRIGHT_PATH || "playwright",
);
const out = "out/m5";
await mkdir(out, { recursive: true });
const mocks = {
  "next/navigation":
    "const params=new URLSearchParams(location.search), router={}; export const useRouter=()=>router,usePathname=()=>location.pathname,useSearchParams=()=>params,notFound=()=>null;",
  "next/link":
    "export default function Link({children,href,...props}){return <a href={href} {...props}>{children}</a>}",
  "@clerk/nextjs": "export const useUser=()=>({}),useClerk=()=>({}),useAuth=()=>({});",
  "@/lib/auth/AuthProvider":
    'const account={user:{id:"account",name:"Account",verificationStatus:"approved"},memberships:[]};export const useAuth=()=>account;',
};
const entry = `
import {createRoot} from "react-dom/client";
import {DesignPreview} from "@/lib/auth/design-preview";
import {ShopAccessProvider} from "@/lib/auth/shop-access";
import {AppShell} from "@/components/shell/AppShell";
import {TooltipProvider} from "@/components/ui/tooltip";
import {Toaster} from "@/components/ui/toast";
import Messages from "@/app/supplier/chat/page";
import {TicketDrawerProvider} from "@/app/supplier/_components/ticket/TicketDrawer";
const before=location.search.includes("before");
createRoot(document.querySelector("#root")).render(<Toaster><TooltipProvider>
 <ShopAccessProvider accountId="account" shop={{id:"shop",name:"Workshop",role:"staff",status:"active"}}>
 <DesignPreview.Provider value={before?null:"supplier"}><AppShell role="supplier"><TicketDrawerProvider><Messages/></TicketDrawerProvider></AppShell></DesignPreview.Provider>
 </ShopAccessProvider></TooltipProvider></Toaster>);`;
const bundle = await build({
  stdin: { contents: entry, resolveDir: process.cwd(), loader: "tsx" },
  jsx: "automatic",
  bundle: true,
  write: false,
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env.NEXT_PUBLIC_API_URL": '"https://fixture.test"',
  },
  plugins: [
    {
      name: "fixtures",
      setup(b) {
        b.onResolve({ filter: /.*/ }, ({ path }) =>
          mocks[path] ? { path, namespace: "fixture" } : undefined,
        );
        b.onLoad({ filter: /.*/, namespace: "fixture" }, ({ path }) => ({
          contents: mocks[path],
          loader: "tsx",
          resolveDir: process.cwd(),
        }));
      },
    },
  ],
});
const from = resolve("src/app/globals.css");
const { css } = await postcss([tailwind()]).process(await readFile(from, "utf8"), {
  from,
});

const at = new Date().toISOString();
const order = {
  id: "ord_12345678",
  clientId: "client_1",
  supplierId: "shop",
  title: "Whiteprint · A1",
  state: "payment_authorized",
  fulfillmentMode: "pickup",
  quantity: 3,
  createdAt: at,
  updatedAt: at,
  timeline: [{ at, state: "payment_authorized", by: "ops" }],
  payoutMilestones: [],
  productionItems: [
    {
      id: "line_1",
      itemName: "Whiteprint · A1",
      quantity: 3,
      artworkLinks: [],
    },
  ],
};

const group = {
  id: "line1",
  body: "Plotter paper is low.",
  createdAt: at,
  mine: false,
  senderFirstName: "Lead",
};
const direct = {
  ...group,
  id: "line2",
  body: "Can you open at 8 tomorrow?",
  senderFirstName: "Crew",
};
const client = {
  type: "client",
  orderId: order.id,
  clientFirstName: "Guest",
  updatedAt: at,
  needsReply: true,
  owner: { firstName: "Lead", mine: false },
  unread: 1,
  chat: { status: "open" },
  lastMessage: {
    id: "c",
    senderLabel: "Client",
    body: "Can we use A1 instead?",
    createdAt: at,
  },
};
const roster = {
  group: { threadId: "group", unread: 2 },
  members: ["Lead", "Crew", "Shift"].map((name, i) => ({
    threadId: "peer" + i,
    firstName: name,
    role: ["owner", "manager", "staff"][i],
    online: i < 2,
    lastActiveAt: i < 2 ? at : null,
    photoFileId: null,
    unread: i === 1 ? 1 : 0,
  })),
  threads: [
    client,
    {
      type: "team",
      kind: "group",
      threadId: "group",
      lastMessage: group,
      updatedAt: at,
      unread: 2,
    },
    {
      type: "team",
      kind: "direct",
      threadId: "peer1",
      lastMessage: direct,
      updatedAt: at,
      unread: 1,
    },
    {
      ...client,
      clientFirstName: "Visitor",
      orderId: "ord_AB38DC11",
      needsReply: false,
      unread: 0,
      owner: { firstName: "Crew", mine: true },
      lastMessage: { ...client.lastMessage, body: "Ready by 3 PM?", id: "c2" },
    },
  ],
  unreadCount: 4,
  teamUnreadCount: 3,
  clientUnreadCount: 1,
  nextOffset: null,
};
let chats;
let lines;
function response(path, body, query) {
  if (path === "/me/team-chats") return chats;
  if (path === "/me/team-chats/presence") return { lastActiveAt: at };
  if (path.startsWith("/me/team-chats/")) {
    const [, , , threadId, action] = path.split("/");
    const messages = lines[threadId];
    const row = chats.threads.find((item) => item.threadId === threadId);
    if (action === "read") {
      if (body.messageId !== messages.at(-1).id) throw Error("Wrong read cursor");
      const peer =
        threadId === "group"
          ? chats.group
          : chats.members.find((item) => item.threadId === threadId);
      chats.teamUnreadCount -= peer.unread;
      chats.unreadCount -= peer.unread;
      peer.unread = row.unread = 0;
      return { ok: true };
    }
    if (action === "messages") {
      const message = {
        id: "out" + messages.length,
        createdAt: at,
        body: body.body,
        mine: true,
        senderFirstName: "Operator",
      };
      row.lastMessage = message;
      messages.push(message);
      return { message };
    }
    const start = messages.findIndex((m) => m.id === query.get("after")) + 1;
    return { threadId, messages: messages.slice(start), nextAfter: null };
  }
  if (path === "/me/shop-chats")
    return { threads: [client], unreadCount: 1, nextOffset: null };
  if (path.endsWith("/client-shop-chat")) {
    const unread = chats.clientUnreadCount;
    chats.unreadCount -= unread;
    chats.threads[0].unread = chats.clientUnreadCount = 0;
    return {
      chat: { status: "open", unread },
      messages: [client.lastMessage],
      nextAfter: null,
    };
  }
  if (path === "/me/clients-coming")
    return {
      here: [{ firstName: "Guest", orderId: order.id, minutes: null }],
      onWay: [
        { firstName: "Client", orderId: "ord_ABCDEF01", minutes: 3 },
        { firstName: "Customer", orderId: "ord_BCDEFA02", minutes: 8 },
      ],
      waiting: [{ firstName: "Visitor", orderId: "ord_FE123402", minutes: null }],
    };
  if (path === "/orders/" + order.id) return { order };
  return {
    knocks: [],
    jobs: [],
    threads: [],
    members: [],
    items: [],
    notifications: [],
    total: 0,
    unreadCount: 0,
    nextOffset: null,
  };
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  for (const width of [390, 1440])
    for (const theme of ["light", "dark"]) {
      chats = structuredClone(roster);
      lines = {
        group: [{ ...group, id: "line0", body: "Checking the stockroom." }, group],
        peer1: [direct],
      };
      const page = await browser.newPage({
        viewport: { width, height: width === 390 ? 844 : 960 },
        colorScheme: theme,
      });
      const pageErrors = [];
      page.setDefaultTimeout(12000);
      page.on("pageerror", (e) => {
        pageErrors.push(e);
        console.error(e.message, e.stack?.slice(0, 400));
      });
      await page.route("**/*", async (route) => {
        const request = route.request(),
          path = new URL(request.url()).pathname;
        if (request.resourceType() === "document")
          return route.fulfill({
            contentType: "text/html; charset=utf-8",
            body:
              '<!doctype html><html class="' +
              theme +
              '"><head><style>' +
              css +
              '</style></head><body class="font-sans antialiased"><div id="root"></div><script src="/app.js"></script></body></html>',
          });
        if (path === "/app.js")
          return route.fulfill({
            contentType: "application/javascript; charset=utf-8",
            body: Buffer.from(bundle.outputFiles[0].contents),
          });
        if (/^\/(fonts|illustrations)\/[a-zA-Z0-9/_.-]+$/.test(path))
          return route.fulfill({ path: "public" + path });
        return route.fulfill({
          json: response(
            path,
            request.postDataJSON(),
            new URL(request.url()).searchParams,
          ),
        });
      });
      const visit = async (path) => {
        await page.goto("https://fixture.test/" + path);
        await page.locator("#main-content").waitFor();
      };
      const snap = async (title) => {
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(350);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        );
        if (overflow > 1) throw Error(title + " overflows by " + overflow);
        await page.screenshot({
          path: out + "/" + width + "-" + theme + "-" + title + ".png",
          animations: "disabled",
        });
      };
      const click = async (name) =>
        page
          .getByRole("button", { name, exact: true })
          .filter({ visible: true })
          .first()
          .click();

      await visit("supplier/chat?before");
      await page.getByText("Can we use A1 instead?", { exact: true }).waitFor();
      await snap("before-messages");
      await visit("supplier/chat");
      await page.getByRole("group", { name: "Team conversations" }).waitFor();
      await snap("after-messages");
      await click("Clients");
      await snap("clients");
      await click("Team");
      await snap("team");
      await page
        .getByRole("group", { name: "Team conversations" })
        .getByRole("button")
        .first()
        .click();
      await page.getByRole("log").getByText("Plotter paper is low.").waitFor();
      await snap("group");
      if (chats.unreadCount !== 2) throw Error("Unread group count");
      if (width === 390) await click("All messages");
      await click("New message to a team member");
      await click("Crew · Manager");
      await page.getByRole("log").getByText("Can you open at 8 tomorrow?").waitFor();
      await page.getByLabel("Team message").fill("Yes, I’ll open up.");
      await click("Send");
      await page.getByRole("log").getByText("Yes, I’ll open up.").waitFor();
      await snap("direct");
      if (chats.unreadCount !== 1) throw Error("Unread private count");
      if (width === 390) await click("All messages");
      await click("Clients");
      await page.getByText("Can we use A1 instead?", { exact: true }).first().click();
      await page.getByRole("log").waitFor();
      await snap("linked-client");
      if (chats.unreadCount !== 0 || !chats.threads[0].needsReply)
        throw Error("Client markers");
      await click(width === 390 ? "Ticket" : "Open the ticket");
      const drawer = page.getByTestId("ticket-drawer");
      await drawer.getByText("Whiteprint · A1").first().waitFor();
      await drawer.getByRole("link", { name: "Open full page" }).waitFor();
      if (pageErrors.length)
        throw Error(
          "Uncaught page error: " + pageErrors.map((e) => e.message).join("; "),
        );
      await page.close();
      console.log(width, theme, "passed");
    }
} finally {
  await browser.close();
}
