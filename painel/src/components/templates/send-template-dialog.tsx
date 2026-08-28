"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { LEADS_JANELA_EXPIRADA, type Template } from "@/lib/mock-data/templates";

export function SendTemplateDialog({ template }: { template: Template }) {
  const [open, setOpen] = useState(false);
  const [leadId, setLeadId] = useState("");

  function handleConfirmar() {
    const lead = LEADS_JANELA_EXPIRADA.find((item) => item.id === leadId);
    if (!lead) return;
    toast.success(`Template enviado para ${lead.nome}`);
    setOpen(false);
    setLeadId("");
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" />}>Enviar template</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Enviar &quot;{template.nome}&quot;</DialogTitle>
          <DialogDescription>
            Escolha um lead com conversa fechada há mais de 24h para reabrir com este
            template.
          </DialogDescription>
        </DialogHeader>
        <Select
          items={LEADS_JANELA_EXPIRADA.map((lead) => ({
            value: lead.id,
            label: `${lead.nome} — ${lead.telefone}`,
          }))}
          value={leadId}
          onValueChange={(value) => setLeadId(value ?? "")}
        >
          <SelectTrigger>
            <SelectValue placeholder="Selecione um lead" />
          </SelectTrigger>
          <SelectContent>
            {LEADS_JANELA_EXPIRADA.map((lead) => (
              <SelectItem key={lead.id} value={lead.id}>
                {lead.nome} — {lead.telefone}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <DialogFooter>
          <Button onClick={handleConfirmar} disabled={!leadId}>
            Confirmar envio
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
