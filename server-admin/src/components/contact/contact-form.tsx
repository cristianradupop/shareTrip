"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { CheckCircle2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { FormField } from "@/components/form-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { clientFetch } from "@/lib/client-api";
import { useValidationMessage } from "@/i18n/validation";
import { CONTACT_TOPICS, contactSchema, type ContactInput } from "server-app/shared";

const EMPTY: ContactInput = { name: "", email: "", topic: undefined as unknown as ContactInput["topic"], message: "", website: "" };

export function ContactForm() {
  const t = useTranslations("home.form");
  const vm = useValidationMessage();
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors, isSubmitting },
  } = useForm<ContactInput>({ resolver: zodResolver(contactSchema), defaultValues: EMPTY });

  const topicItems = CONTACT_TOPICS.map((value) => ({ value, label: t(`topics.${value}`) }));

  async function onSubmit(values: ContactInput) {
    setError(null);
    const result = await clientFetch("/api/contact", { method: "POST", json: values });
    if (!result.ok) {
      // Keep the server's raw text; it is translated at render time so a language switch updates it.
      setError(result.error);
      return;
    }
    reset(EMPTY);
    setSent(true);
  }

  if (sent) {
    return (
      <div className="flex min-h-64 flex-col items-center justify-center gap-4 text-center" role="status">
        <CheckCircle2 aria-hidden className="size-10 text-primary" />
        <div>
          <p className="text-xl font-semibold tracking-tight">{t("sent")}</p>
          <p className="mt-1 text-sm text-muted-foreground">{t("sentBody")}</p>
        </div>
        <Button type="button" variant="outline" className="h-11 px-6" onClick={() => setSent(false)} data-track="contact-send-another">
          {t("sendAnother")}
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={t("name")} htmlFor="contact-name" error={vm(errors.name?.message)} invalid={Boolean(errors.name)}>
          <Input id="contact-name" autoComplete="name" aria-invalid={Boolean(errors.name)} {...register("name")} />
        </FormField>
        <FormField label={t("email")} htmlFor="contact-email" error={vm(errors.email?.message)} invalid={Boolean(errors.email)}>
          <Input id="contact-email" type="email" autoComplete="email" aria-invalid={Boolean(errors.email)} {...register("email")} />
        </FormField>
      </div>

      <FormField label={t("topic")} htmlFor="contact-topic" error={vm(errors.topic?.message)} invalid={Boolean(errors.topic)}>
        <Controller
          control={control}
          name="topic"
          render={({ field: f }) => (
            <Select
              items={topicItems}
              value={f.value ?? null}
              onValueChange={(v) => f.onChange(v ?? undefined)}
              onOpenChange={(open) => !open && f.onBlur()}
            >
              <SelectTrigger id="contact-topic" className="w-full" data-track="contact-topic" aria-invalid={Boolean(errors.topic)}>
                <SelectValue placeholder={t("topicPlaceholder")} />
              </SelectTrigger>
              <SelectContent>
                {topicItems.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </FormField>

      <FormField label={t("message")} htmlFor="contact-message" error={vm(errors.message?.message)} invalid={Boolean(errors.message)}>
        <Textarea id="contact-message" rows={5} className="min-h-32" aria-invalid={Boolean(errors.message)} {...register("message")} />
      </FormField>

      {/* Honeypot: hidden from people and assistive tech; a bot that fills it is dropped by the server. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <input type="text" tabIndex={-1} autoComplete="off" {...register("website")} />
      </div>

      {error && (
        <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive" role="alert">
          {vm(error) ?? error}
        </p>
      )}

      <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={isSubmitting} data-track="contact-send">
        {isSubmitting ? t("sending") : t("send")}
      </Button>
    </form>
  );
}
