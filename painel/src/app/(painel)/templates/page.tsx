import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SendTemplateDialog } from "@/components/templates/send-template-dialog";
import { TEMPLATES } from "@/lib/mock-data/templates";

export default function TemplatesPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Templates</h1>
        <p className="text-sm text-muted-foreground">
          Templates aprovados pela Meta para reabrir conversas encerradas
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {TEMPLATES.map((template) => (
          <Card key={template.id}>
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                {template.nome}
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  {template.categoria}
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">{template.texto}</p>
              <SendTemplateDialog template={template} />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
