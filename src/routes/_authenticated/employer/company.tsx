import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getMyCompany, updateMyCompany, createCompanyForMe } from "@/lib/employer.functions";
import { useEffect, useState } from "react";
import { toast } from "sonner";

export const Route = createFileRoute("/_authenticated/employer/company")({
  head: () => ({ meta: [{ title: "Company profile" }] }),
  component: Page,
});

function Page() {
  const getFn = useServerFn(getMyCompany);
  const updFn = useServerFn(updateMyCompany);
  const createFn = useServerFn(createCompanyForMe);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["my-company"], queryFn: () => getFn() });
  const [form, setForm] = useState<any>({});
  const [newCo, setNewCo] = useState({ name: "", website: "", businessEmail: "" });

  useEffect(() => {
    if (q.data) {
      const c: any = (q.data as any).company ?? {};
      setForm({
        name: c.name ?? "",
        website: c.website ?? "",
        businessEmail: (q.data as any).verificationRequest?.business_email ?? "",
        logo_url: c.logo_url ?? "",
        industry: c.industry ?? "",
        location: c.location ?? "",
        description: c.description ?? "",
      });
    }
  }, [q.data]);

  const update = useMutation({
    mutationFn: () => updFn({ data: form }),
    onSuccess: (result) => {
      toast.success(result.verificationSubmitted ? "Saved. Verification is pending admin review." : "Saved");
      qc.invalidateQueries({ queryKey: ["my-company"] });
    },
    onError: (e: any) => toast.error(e.message),
  });
  const create = useMutation({
    mutationFn: () => createFn({ data: newCo }),
    onSuccess: () => { toast.success("Company submitted for verification"); qc.invalidateQueries({ queryKey: ["my-company"] }); qc.invalidateQueries({ queryKey: ["me"] }); },
    onError: (e: any) => toast.error(e.message),
  });

  if (q.isLoading) return <p>Loading…</p>;

  if (!q.data) {
    return (
      <div className="max-w-lg rounded-xl border bg-white p-5">
        <h2 className="text-lg font-semibold">Create your company</h2>
        <div className="mt-3 space-y-2">
          <input value={newCo.name} onChange={(e) => setNewCo({ ...newCo, name: e.target.value })} placeholder="Company name" className="w-full rounded-md border px-3 py-2 text-sm" />
          <input value={newCo.website} onChange={(e) => setNewCo({ ...newCo, website: e.target.value })} placeholder="https://example.com" className="w-full rounded-md border px-3 py-2 text-sm" />
          <input type="email" value={newCo.businessEmail} onChange={(e) => setNewCo({ ...newCo, businessEmail: e.target.value })} placeholder="Business email" className="w-full rounded-md border px-3 py-2 text-sm" />
          <button onClick={() => create.mutate()} disabled={!newCo.name || !newCo.website || !newCo.businessEmail || create.isPending} className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
            {create.isPending ? "Submitting…" : "Submit for verification"}
          </button>
          <p className="text-xs text-muted-foreground">An admin will review your company website and business email before jobs can go live.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl rounded-xl border bg-white p-5">
      <h2 className="text-lg font-semibold">Company profile</h2>
      {(q.data as any).company?.verification_status !== "verified" && (
        <p className="mt-2 rounded-md border bg-amber-50 p-3 text-sm text-amber-900">
          Company status: {(q.data as any).company?.verification_status ?? "pending"}. Jobs remain private until an admin approves your company.
        </p>
      )}
      <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
        <Field label="Name"><input value={form.name ?? ""} onChange={(e) => setForm({ ...form, name: e.target.value })} className="w-full rounded-md border px-3 py-2 text-sm" /></Field>
        <Field label="Website"><input value={form.website ?? ""} onChange={(e) => setForm({ ...form, website: e.target.value })} className="w-full rounded-md border px-3 py-2 text-sm" /></Field>
        <Field label="Business email"><input type="email" value={form.businessEmail ?? ""} onChange={(e) => setForm({ ...form, businessEmail: e.target.value })} className="w-full rounded-md border px-3 py-2 text-sm" /></Field>
        <Field label="Logo URL"><input value={form.logo_url ?? ""} onChange={(e) => setForm({ ...form, logo_url: e.target.value })} className="w-full rounded-md border px-3 py-2 text-sm" /></Field>
        <Field label="Industry"><input value={form.industry ?? ""} onChange={(e) => setForm({ ...form, industry: e.target.value })} className="w-full rounded-md border px-3 py-2 text-sm" /></Field>
        <Field label="Location"><input value={form.location ?? ""} onChange={(e) => setForm({ ...form, location: e.target.value })} className="w-full rounded-md border px-3 py-2 text-sm" /></Field>
      </div>
      <Field label="About the company">
        <textarea value={form.description ?? ""} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={5} className="w-full rounded-md border px-3 py-2 text-sm" />
      </Field>
      <button onClick={() => update.mutate()} disabled={update.isPending || !form.businessEmail} className="mt-3 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">
        {update.isPending ? "Saving…" : "Save and request verification"}
      </button>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}