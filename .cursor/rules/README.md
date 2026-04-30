# Cursor rules — Actualizer (Virtual Worker Platform)

This folder holds [Cursor project rules](https://docs.cursor.com/context/rules) (`.mdc` files) so the agent stays aligned with how we build **Actualizer** — virtual workers that place calls and run browser tasks.

Use the **60-prompt roadmap** below as the source of truth for phases, scope, and ordering when implementing features. Each prompt is sized so Cursor can ship one chunk cleanly.

---

## Setup phase

1. Create a new Next.js project with TypeScript and the App Router. Install Tailwind CSS. Get it running on localhost.
2. Install shadcn/ui. Set up a clean theme — monochrome base, one accent color in dark blue.
3. Set up Convex in the project. Initialize it. Create a basic test query so I know it's connected.
4. Build the public homepage. Hero section that says "Actualizer — Hire Virtual Workers." Subheading explaining we set up AI workers that make phone calls and run web tasks for you. Two buttons: "Try a Live Demo" and "How It Works."
5. Add a top nav bar to the public site with links for Home, Demo, How It Works, Pricing.

## App shell and database schema

6. Create the internal app shell at `/dashboard`. Sidebar layout on the left with links: Dashboard, Workers, Tasks, Contacts, Exceptions, Settings. Main content on the right. Style it like Linear — clean, monochrome, one accent.
7. Make the sidebar collapsible. Add hover states on links. Highlight the active page.
8. Set up the Convex workers table. Fields: name, type, status, description, configuration as JSON, Retell agent ID, Browser Use config, created date, last run.
9. Add the tasks table to Convex. Fields: worker ID, task type (voice or browser), status, trigger source, started at, completed at, duration, cost, transcript, error message.
10. Add the rest of the Convex tables: call logs, captured data, contacts, customers, exceptions. Use sensible fields for a virtual worker CRM.

## Workers feature

11. Build the Workers page. Grid of worker cards. Each card shows the worker name, type, status badge, tasks today, and success rate.
12. Add an empty state to the Workers page. When there are no workers, show "No workers yet" and a button "Create your first worker."
13. Add a "Create New Worker" button at the top right. Clicking it opens a modal with a form: name, type (Voice via Retell or Browser via Browser Use), description in plain English of what the worker does.
14. Wire the create form to Convex. Save new workers to the database. Close the modal after save and show the new card in the grid.
15. Make worker cards clickable. Open a detail page at `/workers/[id]` showing the worker name, status, and type at the top.
16. Add tabs to the worker detail page: Overview, Task History, Captured Data, Configuration. Stub each tab for now.

## Tasks feature

17. Build the Tasks page. Table with columns for Worker, Type, Status, Started, Duration, Cost. Pull from the tasks table.
18. Add status badges with colors. Green for completed, yellow for in progress, red for failed, gray for queued. Use them across all pages.
19. Add filters at the top of the Tasks page. Filter by worker, by status, by date range.
20. Make task rows expandable. Click a row, it expands inline to show the full transcript, captured fields, and any exceptions.
21. Add an empty state to the Tasks page for when there are no tasks yet.
22. Add a "Live" indicator next to in-progress tasks. A pulsing dot in the accent color so I can see what's running right now.

## Dashboard

23. Build the Dashboard home page. Four summary cards across the top: Total Tasks Today, Success Rate, Exceptions Needing Review, Active Workers.
24. Add an activity feed below the summary cards. Real-time updates like "Maya completed an intake call 2 minutes ago." Pull from tasks and call logs. Stream live using Convex subscriptions.
25. Add a "Recent Captured Data" panel on the right side. Show the latest 5 records pulled in by any worker.
26. Add charts to the Dashboard. A small line chart of tasks per day over the last 7 days. A donut chart of tasks by status today.

## Contacts and exceptions

27. Build the Contacts page. Table with columns: Name, Phone, Email, Last Contacted, Total Interactions, Source.
28. Make contact rows clickable. Open a contact detail view showing every interaction — every call, every field captured across all tasks.
29. Build the Exceptions page. Table of all tasks with exceptions. Columns: Worker, Issue Type, Severity, Started At, Status. Add a "Resolve" button on each row.
30. Add an exception detail view. Click an exception to see the transcript, what went wrong, and a notes field where I can write how I resolved it.

## First polish pass

31. Polish pass on the whole internal product. Every page needs a proper empty state, loading skeletons instead of spinners, and smooth transitions when data updates. Tighten the spacing everywhere.
32. Add toast notifications. When a task starts, completes, or hits an exception, show a toast in the corner.

## Retell voice integration

33. Add the Retell SDK. Set up environment variables for the Retell API key.
34. Build a Convex function that creates a Retell agent from a worker's description. Use Claude API to turn the plain English description into a Retell agent prompt. Save the agent ID back to the worker record.
35. Build a Convex function that triggers an outbound Retell call. Takes a worker ID and phone number, kicks off the call, creates a task record with status "queued."
36. Add a "Test Run" button on the worker detail page for Voice workers. Click it, modal asks for a phone number, triggers the outbound call.
37. Build the live call view. When a call is in progress, show call status (dialing, connected, talking, completed), the live transcript streaming in, and a "Hang up" button.

## Browser Use integration

38. Add Browser Use to the project. Set up the integration so I can run browser automation tasks from a Convex function.
39. For Browser worker types, the configuration screen takes a plain English task description. Use Claude to convert that into Browser Use instructions stored in the worker config.
40. Add a "Test Run" button for Browser workers. Click it, it triggers the browser automation task.
41. Build the live browser view. While a browser task runs, show streaming screenshots of what the browser is doing — current page, what it's clicking, what it's typing.
42. After any task (voice or browser) finishes, parse the captured data into structured fields. Save to the captured data table. Show on the task detail and worker detail pages.

## Manual triggers and templates

43. Add a manual "Run Task" button to each worker card on the Workers page. Click it, fires off a task with default parameters. Quick way to test or run on demand.
44. Build a Worker Templates library. Pre-built templates: Intake Coordinator, Scheduling Assistant, Insurance Verifier, Quality Assurance Caller, Billing Confirmer. Each has a pre-written description and starter config. From the Create Worker modal I can pick a template or start from scratch.

## Public landing and demo

45. Build out the public landing page more. Add a "How It Works" section with three steps: Pick a worker, Describe what they do, Watch them work. Use icons.
46. Add a "Use Cases" section to the landing page. Cards for each industry — Homecare Intake, Insurance Verification, Customer QA Calls, Appointment Scheduling.
47. Build the public Demo page at `/demo`. Heading: "See a Virtual Worker in Action." Show 5 preset worker templates as cards, each with a "Try this Demo" button.
48. When a visitor clicks "Try this Demo," open a flow: ask for their phone number, show what the worker will do, confirm, then trigger the call.
49. While the demo call is happening, show a live dashboard on the visitor's screen. Phone status, live transcript, and a panel where captured data populates in real time as the agent gathers info. This is the wow moment.
50. Add a "Custom Demo" option on the demo page. Visitor types their own scenario in plain English. The system spins up a temporary worker and runs that custom demo on their phone number.

## Chatbot consultant

51. Build a chatbot widget that floats in the corner of every public page. Use Claude API. The system prompt knows about Actualizer, virtual workers, pricing, and use cases.
52. Make the chatbot qualify visitors. It asks: what kind of business, what task they want automated, what system they use today.
53. Make the chatbot recommend a demo. If someone says "we handle a lot of intake calls," the chatbot suggests trying the Intake Coordinator demo and gives them a direct link.
54. Make the chatbot capture leads. If a visitor wants to talk to a real person, the chatbot collects their email and name and saves it to a leads table in Convex.

## Marketing pages

55. Build the "How It Works" page. Detailed walkthrough — what virtual workers are, what they can do, how setup works, what data you get back, how to integrate with your existing tools.
56. Build the Pricing page. Three tiers — Starter (1 worker), Growth (up to 5 workers), Custom (unlimited plus integrations). Each tier has a "Get Started" button that goes to a "Contact Us" form for now, since auth and billing come later.

## API and integrations

57. Build REST API endpoints. Routes to read tasks, read captured data, trigger new tasks, read worker status. Leave them unauthenticated for now — API keys come later. Document the endpoints on a `/docs` page.
58. Add webhook configuration. On a `/settings` page (still no auth), a form to set a webhook URL. When tasks complete or exceptions occur, fire a POST to that URL with the relevant data.

## Admin and final polish

59. Build a private admin view at `/admin`. Show every demo that has run on the public site, who ran them, what was captured, and the leads table. So I can see incoming activity from prospects.
60. Final polish pass. Go through every page — public and internal — and make sure empty states, loading states, transitions, and copy all feel finished. Add favicons, meta tags, OG images. Make the whole thing feel like a real product I can put in front of a sales prospect tomorrow.

---

## Milestone guide

| Stage | Outcome |
|-------|---------|
| Through **30** | Working internal CRM |
| Through **42** | Workers doing real voice/browser work |
| Through **50** | Public demo live |
| Through **60** | Demo-ready, shippable pre-auth product |

Auth, billing, and API key gating are a **later phase** after the core is validated.

---

## Adding `.mdc` rules here

- Put focused rules in `.mdc` files with YAML frontmatter (`description`, `globs` or `alwaysApply`).
- Keep each rule short and actionable; use this README for long-form roadmap context.
- See repository root `AGENTS.md` for Next.js version-specific notes.

Environment variable names for integrations are documented in `.env.example`.
