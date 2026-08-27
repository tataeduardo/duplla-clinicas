import { CalendarioMensal } from "@/components/agenda/calendario-mensal";

export default function AgendaPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Agenda</h1>
        <p className="text-sm text-muted-foreground">
          Agendamentos sincronizados com o Google Calendar
        </p>
      </div>
      <CalendarioMensal />
    </div>
  );
}
