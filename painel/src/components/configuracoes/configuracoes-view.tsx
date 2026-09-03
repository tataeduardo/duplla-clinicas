"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { HorarioDiaRow } from "./horario-dia-row";
import { ProfissionaisCard } from "./profissionais-card";
import {
  fetchConfiguracoes,
  salvarConfiguracoes,
  testarConexaoWhatsapp,
  type HorarioDia,
  type TipoClinica,
} from "@/lib/api/configuracoes";
import { SessaoExpiradaError } from "@/lib/api/sessao";

const TIPOS: { value: TipoClinica; label: string }[] = [
  { value: "odontologica", label: "Odontológica" },
  { value: "estetica", label: "Estética" },
  { value: "outro", label: "Outro" },
];

const HORARIO_PADRAO: HorarioDia[] = [
  { dia: "Segunda", ativo: true, abertura: "09:00", fechamento: "18:00" },
  { dia: "Terça", ativo: true, abertura: "09:00", fechamento: "18:00" },
  { dia: "Quarta", ativo: true, abertura: "09:00", fechamento: "18:00" },
  { dia: "Quinta", ativo: true, abertura: "09:00", fechamento: "18:00" },
  { dia: "Sexta", ativo: true, abertura: "09:00", fechamento: "18:00" },
  { dia: "Sábado", ativo: true, abertura: "09:00", fechamento: "13:00" },
  { dia: "Domingo", ativo: false, abertura: "09:00", fechamento: "13:00" },
];

export function ConfiguracoesView() {
  const router = useRouter();
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const [nome, setNome] = useState("");
  const [tipo, setTipo] = useState<TipoClinica>("odontologica");
  const [telefoneWhatsapp, setTelefoneWhatsapp] = useState("");
  const [promptCustomizado, setPromptCustomizado] = useState("");
  const [horarioFuncionamento, setHorarioFuncionamento] = useState<HorarioDia[]>(HORARIO_PADRAO);
  const [duracaoPadraoMinutos, setDuracaoPadraoMinutos] = useState(30);
  const [antecedenciaMinimaHoras, setAntecedenciaMinimaHoras] = useState(0);
  const [servicosPrestadosTexto, setServicosPrestadosTexto] = useState("");
  const [whatsappPhoneNumberId, setWhatsappPhoneNumberId] = useState("");
  const [whatsappAccessTokenInput, setWhatsappAccessTokenInput] = useState("");
  const [whatsappConfigurado, setWhatsappConfigurado] = useState(false);
  const [telefoneTeste, setTelefoneTeste] = useState("");
  const [testando, setTestando] = useState(false);
  const [desconectando, setDesconectando] = useState(false);

  const carregarConfiguracoes = useCallback(() => {
    setCarregando(true);
    setErro(false);
    fetchConfiguracoes()
      .then((dados) => {
        setNome(dados.nome);
        setTipo(dados.tipo ?? "odontologica");
        setTelefoneWhatsapp(dados.telefoneWhatsapp ?? "");
        setPromptCustomizado(dados.promptCustomizado ?? "");
        setHorarioFuncionamento(
          dados.horarioFuncionamento && dados.horarioFuncionamento.length > 0
            ? dados.horarioFuncionamento
            : HORARIO_PADRAO,
        );
        setDuracaoPadraoMinutos(dados.duracaoPadraoMinutos);
        setAntecedenciaMinimaHoras(dados.antecedenciaMinimaHoras);
        setServicosPrestadosTexto((dados.servicosPrestados ?? []).join(", "));
        setWhatsappPhoneNumberId(dados.whatsappPhoneNumberId ?? "");
        setWhatsappConfigurado(dados.whatsappConfigurado);
        setCarregando(false);
      })
      .catch((err) => {
        if (err instanceof SessaoExpiradaError) {
          router.push("/login");
          return;
        }
        setErro(true);
        setCarregando(false);
      });
  }, [router]);

  useEffect(() => {
    carregarConfiguracoes();
  }, [carregarConfiguracoes]);

  function handleAlterarHorario(horarioAtualizado: HorarioDia) {
    setHorarioFuncionamento((atual) =>
      atual.map((horario) => (horario.dia === horarioAtualizado.dia ? horarioAtualizado : horario)),
    );
  }

  async function handleSalvar() {
    const servicosPrestados = Array.from(
      new Set(
        servicosPrestadosTexto
          .split(",")
          .map((servico) => servico.trim())
          .filter((servico) => servico.length > 0),
      ),
    );

    setSalvando(true);
    try {
      await salvarConfiguracoes({
        nome: nome.trim(),
        tipo,
        promptCustomizado: promptCustomizado.trim() || null,
        horarioFuncionamento,
        duracaoPadraoMinutos,
        antecedenciaMinimaHoras,
        servicosPrestados,
        whatsappPhoneNumberId: whatsappPhoneNumberId.trim() || null,
        ...(whatsappAccessTokenInput.trim()
          ? { whatsappAccessToken: whatsappAccessTokenInput.trim() }
          : {}),
      });
      setWhatsappAccessTokenInput("");
      toast.success("Configurações salvas");
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error(err instanceof Error ? err.message : "Não foi possível salvar as configurações");
    } finally {
      setSalvando(false);
    }
  }

  async function handleDesconectarWhatsapp() {
    setDesconectando(true);
    try {
      await salvarConfiguracoes({ whatsappPhoneNumberId: null, whatsappAccessToken: null });
      setWhatsappPhoneNumberId("");
      setWhatsappConfigurado(false);
      setWhatsappAccessTokenInput("");
      toast.success("WhatsApp desconectado");
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error(err instanceof Error ? err.message : "Não foi possível desconectar o WhatsApp");
    } finally {
      setDesconectando(false);
    }
  }

  async function handleTestarConexao() {
    setTestando(true);
    try {
      await testarConexaoWhatsapp(telefoneTeste.trim());
      toast.success("Mensagem de teste enviada!");
    } catch (err) {
      if (err instanceof SessaoExpiradaError) {
        router.push("/login");
        return;
      }
      toast.error(err instanceof Error ? err.message : "Não foi possível enviar a mensagem de teste");
    } finally {
      setTestando(false);
    }
  }

  if (erro) {
    return (
      <div className="flex h-96 items-center justify-center rounded-lg border bg-background text-sm text-muted-foreground">
        Não foi possível carregar as configurações.
      </div>
    );
  }

  if (carregando) {
    return (
      <div className="flex h-96 items-center justify-center rounded-lg border bg-background text-sm text-muted-foreground">
        Carregando configurações...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Configurações</h1>
        <p className="text-sm text-muted-foreground">
          Dados da clínica e comportamento do agente de IA
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Dados da clínica</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="nome">Nome da clínica</Label>
              <Input id="nome" value={nome} onChange={(event) => setNome(event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tipo">Tipo</Label>
              <Select
                items={TIPOS}
                value={tipo}
                onValueChange={(valor) => valor && setTipo(valor as TipoClinica)}
              >
                <SelectTrigger id="tipo" className="w-full">
                  <SelectValue placeholder="Selecione o tipo" />
                </SelectTrigger>
                <SelectContent>
                  {TIPOS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="whatsapp">Número de WhatsApp conectado</Label>
            <div className="flex items-center gap-2">
              <Input id="whatsapp" value={telefoneWhatsapp} readOnly />
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400">
                Conectado
              </span>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Conexão com WhatsApp</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="whatsapp-phone-id">ID do número de telefone (phone_number_id)</Label>
              <Input
                id="whatsapp-phone-id"
                value={whatsappPhoneNumberId}
                onChange={(event) => setWhatsappPhoneNumberId(event.target.value)}
                placeholder="Ex.: 123456789012345"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="whatsapp-token">Token de acesso</Label>
              <Input
                id="whatsapp-token"
                type="password"
                value={whatsappAccessTokenInput}
                onChange={(event) => setWhatsappAccessTokenInput(event.target.value)}
                placeholder={
                  whatsappConfigurado
                    ? "•••• configurado (deixe em branco para manter)"
                    : "Cole o token de acesso"
                }
              />
            </div>
          </div>
          <div className="space-y-2 border-t pt-4">
            <Label htmlFor="whatsapp-teste">Enviar mensagem de teste</Label>
            <div className="flex gap-2">
              <Input
                id="whatsapp-teste"
                value={telefoneTeste}
                onChange={(event) => setTelefoneTeste(event.target.value)}
                placeholder="Ex.: +5511999998888"
              />
              <Button
                type="button"
                variant="outline"
                onClick={handleTestarConexao}
                disabled={testando || !telefoneTeste.trim()}
              >
                {testando ? "Enviando..." : "Enviar teste"}
              </Button>
            </div>
          </div>
          {whatsappConfigurado && (
            <div className="border-t pt-4">
              <Button
                type="button"
                variant="ghost"
                className="text-destructive"
                onClick={handleDesconectarWhatsapp}
                disabled={desconectando}
              >
                {desconectando ? "Desconectando..." : "Desconectar WhatsApp"}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Prompt do agente</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <Label htmlFor="prompt">Prompt customizado</Label>
          <Textarea
            id="prompt"
            value={promptCustomizado}
            onChange={(event) => setPromptCustomizado(event.target.value)}
            rows={4}
            placeholder="Ex.: Seja acolhedor e profissional. Use uma linguagem simples, sem jargões técnicos."
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Serviços prestados</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          <Label htmlFor="servicos">Serviços (separados por vírgula)</Label>
          <Input
            id="servicos"
            value={servicosPrestadosTexto}
            onChange={(event) => setServicosPrestadosTexto(event.target.value)}
            placeholder="Ex.: Limpeza, Clareamento, Implante"
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Regras de agendamento</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="duracao">Duração padrão da consulta (minutos)</Label>
            <Input
              id="duracao"
              type="number"
              min={1}
              value={duracaoPadraoMinutos}
              onChange={(event) => setDuracaoPadraoMinutos(Number(event.target.value))}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="antecedencia">Antecedência mínima para agendar (horas)</Label>
            <Input
              id="antecedencia"
              type="number"
              min={0}
              value={antecedenciaMinimaHoras}
              onChange={(event) => setAntecedenciaMinimaHoras(Number(event.target.value))}
            />
          </div>
        </CardContent>
      </Card>

      <ProfissionaisCard />

      <Card>
        <CardHeader>
          <CardTitle>Horário de funcionamento</CardTitle>
        </CardHeader>
        <CardContent>
          {horarioFuncionamento.map((horario) => (
            <HorarioDiaRow key={horario.dia} horario={horario} onAlterar={handleAlterarHorario} />
          ))}
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button onClick={handleSalvar} disabled={salvando}>
          {salvando ? "Salvando..." : "Salvar alterações"}
        </Button>
      </div>
    </div>
  );
}
