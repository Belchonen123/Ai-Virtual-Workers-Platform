"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAction, useQuery } from "convex/react";

import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { applyMessageTemplate } from "@/lib/applyMessageTemplate";
import {
  buildComposerTemplateRoot,
  type MergeProfileContact,
} from "@/lib/composerTemplateRoot";
import { mergeFieldCatalog, listTopLevelKeysFromJsonObject } from "@/lib/merge-fields";
import { interpolateTemplate } from "@/lib/templateInterpolation";
import { UseTemplatePicker } from "@/components/messaging/UseTemplatePicker";
import {
  InterpolatableTextArea,
  InterpolatableTextField,
} from "@/components/dashboard/InterpolatableTextField";

const controlClass = cn(
  "w-full rounded-md border border-border/60 bg-background px-3 py-2 text-sm",
  "text-foreground placeholder:text-muted-foreground shadow-xs",
  "focus-visible:ring-2 focus-visible:ring-ring/40 focus-visible:outline-none",
);

export function MessengerDock({
  workspaceId,
  contactId,
  channel,
  heading = "Send",
  withTopBorder = true,
  composerDraftVersion = 0,
  draftEmail,
  draftSms,
}: {
  workspaceId: Id<"workspaces"> | undefined;
  contactId: Id<"contacts">;
  channel: "email" | "sms" | "voice";
  /** e.g. "Reply (Resend)" in inbox */
  heading?: string;
  withTopBorder?: boolean;
  /** Bump to apply `draftEmail` / `draftSms` from parent (e.g. AI next-best-action). */
  composerDraftVersion?: number;
  draftEmail?: { subject: string; htmlBody: string } | null;
  draftSms?: { body: string } | null;
}) {
  const mergeProfile = useQuery(
    api.contacts.mergeProfile,
    contactId ? { contactId } : "skip",
  );
  const workspace = useQuery(
    api.workspaces.getById,
    workspaceId ? { workspaceId } : "skip",
  );

  const templateRoot = useMemo(() => {
    if (!mergeProfile) {
      return buildComposerTemplateRoot(null, workspace ?? null);
    }
    return buildComposerTemplateRoot(mergeProfile, workspace ?? null);
  }, [mergeProfile, workspace]);

  if (!workspaceId || channel === "voice") {
    return null;
  }

  if (channel === "email") {
    return (
      <EmailMessengerBody
        workspaceId={workspaceId}
        contactId={contactId}
        heading={heading}
        templateRoot={templateRoot}
        mergeProfile={mergeProfile}
        withTopBorder={withTopBorder}
        composerDraftVersion={composerDraftVersion}
        draftEmail={draftEmail}
      />
    );
  }

  return (
    <SmsMessengerBody
      workspaceId={workspaceId}
      contactId={contactId}
      heading={heading}
      templateRoot={templateRoot}
      mergeProfile={mergeProfile}
      withTopBorder={withTopBorder}
      composerDraftVersion={composerDraftVersion}
      draftSms={draftSms}
    />
  );
}

function EmailMessengerBody({
  workspaceId,
  contactId,
  heading,
  templateRoot,
  mergeProfile,
  withTopBorder,
  composerDraftVersion = 0,
  draftEmail,
}: {
  workspaceId: Id<"workspaces">;
  contactId: Id<"contacts">;
  heading: string;
  templateRoot: Record<string, unknown>;
  mergeProfile: MergeProfileContact | null | undefined;
  withTopBorder: boolean;
  composerDraftVersion?: number;
  draftEmail?: { subject: string; htmlBody: string } | null;
}) {
  const contactsWithEmail = useQuery(api.inbox.listContactsWithEmail, {
    workspaceId,
  });
  const sendEmail = useAction(api.resend.sendEmail);

  const contactFieldDefs = useQuery(api.customFieldDefs.list, { entity: "contact" });
  const workspaceCustomSnapshot = useQuery(api.customValues.getForDefaultWorkspace);
  const mergeFieldOptions = useMemo(
    () =>
      mergeFieldCatalog({
        contactCustomFieldKeys: (contactFieldDefs ?? []).map((d) => d.key),
        workspaceCustomValueKeys: listTopLevelKeysFromJsonObject(
          workspaceCustomSnapshot?.customValues,
        ),
      }),
    [contactFieldDefs, workspaceCustomSnapshot],
  );

  const [contactIdLocal, setContactIdLocal] = useState<string>(contactId);
  const [toOverride, setToOverride] = useState("");
  const [subject, setSubject] = useState("Re: thread");
  const [htmlBody, setHtmlBody] = useState("<p></p>");
  const [sendErr, setSendErr] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const lastEmailDraftVersionRef = useRef(0);

  useEffect(() => {
    lastEmailDraftVersionRef.current = 0;
  }, [contactId]);

  useEffect(() => {
    if (!draftEmail || composerDraftVersion <= 0) return;
    if (composerDraftVersion === lastEmailDraftVersionRef.current) return;
    lastEmailDraftVersionRef.current = composerDraftVersion;
    setSubject(draftEmail.subject);
    setHtmlBody(draftEmail.htmlBody);
  }, [draftEmail, composerDraftVersion]);

  useEffect(() => {
    setContactIdLocal(contactId);
  }, [contactId]);

  const selectedContact = useMemo(() => {
    if (!contactIdLocal || !contactsWithEmail) return null;
    return contactsWithEmail.find((c) => c._id === contactIdLocal) ?? null;
  }, [contactIdLocal, contactsWithEmail]);

  const to = toOverride.trim() || selectedContact?.email || "";

  async function onSend() {
    const toIx = interpolateTemplate(to, templateRoot).trim();
    if (!toIx.includes("@")) {
      setSendErr("Set a valid To address.");
      return;
    }
    setSendErr(null);
    setSending(true);
    try {
      const htmlIx = interpolateTemplate(htmlBody.trim(), templateRoot);
      const textIx =
        htmlIx.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      await sendEmail({
        workspaceId,
        contactId: contactIdLocal as Id<"contacts">,
        to: toIx,
        subject: interpolateTemplate(subject.trim(), templateRoot),
        html: htmlIx,
        text: textIx,
      });
    } catch (e) {
      setSendErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      className={cn(
        "px-4 py-3",
        withTopBorder && "border-t border-border/50",
      )}
    >
      <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {heading}
      </p>
      <UseTemplatePicker
        channel="email"
        disabled={sending || mergeProfile === undefined}
        className="mt-2"
        onApply={(t) => {
          const applied = applyMessageTemplate(t, templateRoot);
          if ("html" in applied) {
            setSubject(applied.subject);
            setHtmlBody(applied.html);
          }
        }}
      />
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <select
          value={contactIdLocal}
          onChange={(e) => setContactIdLocal(e.target.value)}
          className={cn(controlClass, "cursor-pointer sm:col-span-2")}
        >
          <option value="">Contact…</option>
          {contactsWithEmail?.map((c) => (
            <option key={c._id} value={c._id}>
              {c.displayName} ({c.email})
            </option>
          ))}
        </select>
        <InterpolatableTextField
          options={mergeFieldOptions}
          value={toOverride}
          onChange={setToOverride}
          placeholder={selectedContact?.email ? "To override" : "To"}
          className={cn(controlClass, "sm:col-span-2")}
        />
        <InterpolatableTextField
          options={mergeFieldOptions}
          value={subject}
          onChange={setSubject}
          className={cn(controlClass, "sm:col-span-2")}
        />
        <InterpolatableTextArea
          options={mergeFieldOptions}
          value={htmlBody}
          onChange={setHtmlBody}
          rows={3}
          className={cn(controlClass, "font-mono text-xs sm:col-span-2")}
        />
      </div>
      {sendErr ? <p className="mt-2 text-sm text-destructive">{sendErr}</p> : null}
      <button
        type="button"
        disabled={sending}
        onClick={() => void onSend()}
        className={cn(buttonVariants({ size: "sm" }), "mt-2")}
      >
        {sending ? "Sending…" : "Send"}
      </button>
    </div>
  );
}

function SmsMessengerBody({
  workspaceId,
  contactId,
  heading,
  templateRoot,
  mergeProfile,
  withTopBorder,
  composerDraftVersion = 0,
  draftSms,
}: {
  workspaceId: Id<"workspaces">;
  contactId: Id<"contacts">;
  heading: string;
  templateRoot: Record<string, unknown>;
  mergeProfile: MergeProfileContact | null | undefined;
  withTopBorder: boolean;
  composerDraftVersion?: number;
  draftSms?: { body: string } | null;
}) {
  const contactsWithPhone = useQuery(api.inbox.listContactsWithPhone, {
    workspaceId,
  });
  const sendSms = useAction(api.telnyx.sendSms);

  const contactFieldDefs = useQuery(api.customFieldDefs.list, { entity: "contact" });
  const workspaceCustomSnapshot = useQuery(api.customValues.getForDefaultWorkspace);
  const mergeFieldOptions = useMemo(
    () =>
      mergeFieldCatalog({
        contactCustomFieldKeys: (contactFieldDefs ?? []).map((d) => d.key),
        workspaceCustomValueKeys: listTopLevelKeysFromJsonObject(
          workspaceCustomSnapshot?.customValues,
        ),
      }),
    [contactFieldDefs, workspaceCustomSnapshot],
  );

  const [contactIdLocal, setContactIdLocal] = useState<string>(contactId);
  const [toOverride, setToOverride] = useState("");
  const [smsBody, setSmsBody] = useState("");
  const [sendErr, setSendErr] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const lastSmsDraftVersionRef = useRef(0);

  useEffect(() => {
    lastSmsDraftVersionRef.current = 0;
  }, [contactId]);

  useEffect(() => {
    if (!draftSms || composerDraftVersion <= 0) return;
    if (composerDraftVersion === lastSmsDraftVersionRef.current) return;
    lastSmsDraftVersionRef.current = composerDraftVersion;
    setSmsBody(draftSms.body);
  }, [draftSms, composerDraftVersion]);

  useEffect(() => {
    setContactIdLocal(contactId);
  }, [contactId]);

  const selected = useMemo(() => {
    if (!contactIdLocal || !contactsWithPhone) return null;
    return contactsWithPhone.find((c) => c._id === contactIdLocal) ?? null;
  }, [contactIdLocal, contactsWithPhone]);

  const to =
    toOverride.trim() ||
    selected?.phoneE164 ||
    selected?.phone ||
    "";

  async function onSend() {
    const toIx = interpolateTemplate(to.trim(), templateRoot).trim();
    if (!toIx || !toIx.startsWith("+")) {
      setSendErr("Use an E.164 phone (e.g. +15551234567) for Telnyx.");
      return;
    }
    if (!smsBody.trim()) {
      setSendErr("Message is empty.");
      return;
    }
    setSendErr(null);
    setSending(true);
    try {
      await sendSms({
        workspaceId,
        contactId: contactIdLocal as Id<"contacts">,
        to: toIx,
        text: interpolateTemplate(smsBody.trim(), templateRoot),
      });
      setSmsBody("");
    } catch (e) {
      setSendErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      className={cn(
        "px-4 py-3",
        withTopBorder && "border-t border-border/50",
      )}
    >
      <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
        {heading}
      </p>
      <UseTemplatePicker
        channel="sms"
        disabled={sending || mergeProfile === undefined}
        className="mt-2"
        onApply={(t) => {
          const applied = applyMessageTemplate(t, templateRoot);
          if ("text" in applied && !("html" in applied)) {
            setSmsBody(applied.text);
          }
        }}
      />
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <select
          value={contactIdLocal}
          onChange={(e) => setContactIdLocal(e.target.value)}
          className={cn(controlClass, "cursor-pointer sm:col-span-2")}
        >
          <option value="">Contact…</option>
          {contactsWithPhone?.map((c) => (
            <option key={c._id} value={c._id}>
              {c.displayName} ({c.phoneE164 || c.phone})
            </option>
          ))}
        </select>
        <InterpolatableTextField
          options={mergeFieldOptions}
          value={toOverride}
          onChange={setToOverride}
          placeholder={selected?.phoneE164 ? "To override (E.164)" : "To (E.164)"}
          className={cn(controlClass, "sm:col-span-2 font-mono text-xs")}
        />
        <InterpolatableTextArea
          options={mergeFieldOptions}
          value={smsBody}
          onChange={setSmsBody}
          rows={3}
          placeholder="SMS body (plain text)"
          className={cn(controlClass, "font-mono text-xs sm:col-span-2")}
        />
      </div>
      {sendErr ? <p className="mt-2 text-sm text-destructive">{sendErr}</p> : null}
      <button
        type="button"
        disabled={sending}
        onClick={() => void onSend()}
        className={cn(buttonVariants({ size: "sm" }), "mt-2")}
      >
        {sending ? "Sending…" : "Send SMS (Telnyx)"}
      </button>
    </div>
  );
}
