import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useSettings } from "@/hooks/useSettings";
import { Dialog } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea, FormField } from "@/components/ui/form";
import { Avatar } from "@/components/ui/misc";
import { SignedAvatar } from "@/components/SignedImage";
import { useToast } from "@/components/ui/toast";
import { uploadFile, removeFile } from "@/lib/storage";
import { errMsg } from "@/lib/utils";
import type { Child } from "@/types";

const phone = z.string().trim().regex(/^[+\d][\d\s\-()]{5,19}$/, "Enter a valid phone number");
const schema = z.object({
  full_name: z.string().trim().min(2, "Full name is required").max(120),
  date_of_birth: z.string().min(1, "Date of birth is required").refine((d) => new Date(d) <= new Date(), "Cannot be in the future"),
  gender: z.enum(["male", "female"], { errorMap: () => ({ message: "Select gender" }) }),
  address: z.string().trim().max(200).optional().or(z.literal("")),
  guardian_name: z.string().trim().min(2, "Parent/guardian name is required"),
  guardian_phone: phone,
  guardian_email: z.string().trim().email("Invalid e-mail").optional().or(z.literal("")),
  emergency_contact_name: z.string().trim().max(120).optional().or(z.literal("")),
  emergency_contact_phone: phone.optional().or(z.literal("")),
  registration_date: z.string().min(1, "Required"),
  sport_category: z.string().trim().max(60).optional().or(z.literal("")),
  training_group_id: z.string().optional().or(z.literal("")),
  assigned_coach_id: z.string().optional().or(z.literal("")),
  fee_structure_id: z.string().optional().or(z.literal("")),
  status: z.enum(["active", "inactive", "suspended", "graduated"]),
  notes: z.string().max(2000).optional().or(z.literal("")),
});
type V = z.infer<typeof schema>;

export function ChildForm({ open, onClose, child }: { open: boolean; onClose: () => void; child?: Child | null }) {
  const { user } = useAuth(); const { today } = useSettings(); const { toast } = useToast(); const qc = useQueryClient();
  const [photo, setPhoto] = React.useState<File | null>(null); const [preview, setPreview] = React.useState<string | null>(null);
  const { data: groups } = useQuery({ queryKey: ["groups-opt"], queryFn: async () => (await supabase.from("training_groups").select("id,name").eq("is_active", true).order("name")).data ?? [] });
  const { data: coaches } = useQuery({ queryKey: ["coaches-opt"], queryFn: async () => (await supabase.from("coaches").select("id,full_name").eq("is_active", true).order("full_name")).data ?? [] });
  const { data: fees } = useQuery({ queryKey: ["fee-structs-opt"], queryFn: async () => (await supabase.from("fee_structures").select("id,name,amount").eq("is_active", true).order("name")).data ?? [] });
  const blank: V = { full_name: "", date_of_birth: "", gender: "male", address: "", guardian_name: "", guardian_phone: "", guardian_email: "", emergency_contact_name: "", emergency_contact_phone: "", registration_date: today(), sport_category: "Football", training_group_id: "", assigned_coach_id: "", fee_structure_id: "", status: "active", notes: "" };
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<V>({ resolver: zodResolver(schema), defaultValues: blank });
  React.useEffect(() => { if (open) { setPhoto(null); setPreview(null); reset(child ? { ...blank, ...Object.fromEntries(Object.entries(child).map(([k, v]) => [k, v ?? ""])) } as V : blank); } /* eslint-disable-next-line */ }, [open, child]);

  async function onSubmit(v: V) {
    try {
      const payload = { ...v, address: v.address || null, guardian_email: v.guardian_email || null, emergency_contact_name: v.emergency_contact_name || null, emergency_contact_phone: v.emergency_contact_phone || null,
        sport_category: v.sport_category || null, training_group_id: v.training_group_id || null, assigned_coach_id: v.assigned_coach_id || null, fee_structure_id: v.fee_structure_id || null, notes: v.notes || null };
      const id = child?.id ?? crypto.randomUUID();
      if (child) { const { error } = await supabase.from("children").update(payload).eq("id", id); if (error) throw error; }
      else { const { error } = await supabase.from("children").insert({ ...payload, id, created_by: user!.id }); if (error) throw error; }
      if (photo) {
        const path = await uploadFile("child-photos", id, photo, 5);
        const { error } = await supabase.from("children").update({ photo_path: path }).eq("id", id); if (error) throw error;
        if (child?.photo_path) await removeFile("child-photos", child.photo_path).catch(() => {});
      }
      toast(child ? "Child updated" : "Child registered"); qc.invalidateQueries({ queryKey: ["children"] }); qc.invalidateQueries({ queryKey: ["child", id] }); qc.invalidateQueries({ queryKey: ["dashboard"] }); onClose();
    } catch (e) { toast(errMsg(e), "error"); }
  }
  const E = (k: keyof V) => errors[k]?.message as string | undefined;
  return (
    <Dialog open={open} onClose={onClose} title={child ? "Edit child" : "Register new child"} className="sm:max-w-2xl"
      footer={<><Button variant="outline" onClick={onClose}>Cancel</Button><Button loading={isSubmitting} onClick={handleSubmit(onSubmit)}>{child ? "Save changes" : "Register child"}</Button></>}>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <div className="flex items-center gap-4">
          {preview ? <img src={preview} alt="" className="h-20 w-20 rounded-full object-cover" /> : child?.photo_path ? <SignedAvatar path={child.photo_path} name={child.full_name} size={80} /> : <Avatar name={child?.full_name ?? "?"} size={80} />}
          <label className="press inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg bg-secondary px-4 text-sm font-semibold hover:bg-navy-100"><Camera className="h-4 w-4" />Upload photo
            <input hidden type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => { const f = e.target.files?.[0]; if (f) { if (f.size > 5 * 1024 * 1024) return toast("Photo must be under 5 MB", "error"); setPhoto(f); setPreview(URL.createObjectURL(f)); } }} /></label>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Full name" required error={E("full_name")} className="sm:col-span-2"><Input aria-invalid={!!errors.full_name} {...register("full_name")} /></FormField>
          <FormField label="Date of birth" required error={E("date_of_birth")}><Input type="date" {...register("date_of_birth")} /></FormField>
          <FormField label="Gender" required error={E("gender")}><Select {...register("gender")}><option value="male">Male</option><option value="female">Female</option></Select></FormField>
          <FormField label="Island / address" error={E("address")} className="sm:col-span-2"><Input {...register("address")} /></FormField>
          <FormField label="Parent / guardian name" required error={E("guardian_name")}><Input {...register("guardian_name")} /></FormField>
          <FormField label="Parent contact number" required error={E("guardian_phone")}><Input type="tel" inputMode="tel" {...register("guardian_phone")} /></FormField>
          <FormField label="Parent e-mail" error={E("guardian_email")} className="sm:col-span-2"><Input type="email" {...register("guardian_email")} /></FormField>
          <FormField label="Emergency contact name" error={E("emergency_contact_name")}><Input {...register("emergency_contact_name")} /></FormField>
          <FormField label="Emergency contact number" error={E("emergency_contact_phone")}><Input type="tel" inputMode="tel" {...register("emergency_contact_phone")} /></FormField>
          <FormField label="Registration date" required error={E("registration_date")}><Input type="date" {...register("registration_date")} /></FormField>
          <FormField label="Sports category"><Input {...register("sport_category")} /></FormField>
          <FormField label="Training group"><Select {...register("training_group_id")}><option value="">— None —</option>{groups?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</Select></FormField>
          <FormField label="Assigned coach"><Select {...register("assigned_coach_id")}><option value="">— None —</option>{coaches?.map((c) => <option key={c.id} value={c.id}>{c.full_name}</option>)}</Select></FormField>
          <FormField label="Monthly fee plan" hint="Leave empty to use the default fee"><Select {...register("fee_structure_id")}><option value="">Default fee</option>{fees?.map((f) => <option key={f.id} value={f.id}>{f.name} — MVR {f.amount}</option>)}</Select></FormField>
          <FormField label="Status" required><Select {...register("status")}><option value="active">Active</option><option value="inactive">Inactive</option><option value="suspended">Suspended</option><option value="graduated">Graduated</option></Select></FormField>
          <FormField label="Additional notes" className="sm:col-span-2"><Textarea {...register("notes")} /></FormField>
        </div>
      </form>
    </Dialog>
  );
}
