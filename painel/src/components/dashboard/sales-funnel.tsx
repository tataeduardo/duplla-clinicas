import type { FunnelStage } from "@/lib/mock-data/dashboard";

const CHART_WIDTH = 400;
const BAND_HEIGHT = 64;
const BAND_GAP = 10;
const WIDTH_FLOOR = 0.42;

const LABEL_TEXT_STYLE = {
  fill: "white",
  stroke: "rgba(0,0,0,0.45)",
  strokeWidth: 0.6,
  paintOrder: "stroke",
} as const;

function larguraFracao(valor: number, minValor: number, maxValor: number): number {
  if (maxValor === minValor) return 1;
  return WIDTH_FLOOR + (1 - WIDTH_FLOOR) * ((valor - minValor) / (maxValor - minValor));
}

export function SalesFunnel({ data }: { data: FunnelStage[] }) {
  const valores = data.map((item) => item.value);
  const maxValor = Math.max(...valores);
  const minValor = Math.min(...valores);
  const larguras = data.map(
    (item) => larguraFracao(item.value, minValor, maxValor) * CHART_WIDTH,
  );
  const alturaTotal = data.length * BAND_HEIGHT + (data.length - 1) * BAND_GAP;

  return (
    <div className="mx-auto w-full max-w-lg">
      <svg
        viewBox={`0 0 ${CHART_WIDTH} ${alturaTotal}`}
        className="h-auto w-full"
        role="img"
        aria-label="Funil de vendas"
      >
        {data.map((stage, index) => {
          const yTopo = index * (BAND_HEIGHT + BAND_GAP);
          const yBase = yTopo + BAND_HEIGHT;
          const larguraTopo = index === 0 ? larguras[0] : larguras[index - 1];
          const larguraBase = larguras[index];
          const xTopoEsq = (CHART_WIDTH - larguraTopo) / 2;
          const xTopoDir = xTopoEsq + larguraTopo;
          const xBaseEsq = (CHART_WIDTH - larguraBase) / 2;
          const xBaseDir = xBaseEsq + larguraBase;
          const opacidade = 0.55 + (index / Math.max(data.length - 1, 1)) * 0.45;

          return (
            <g key={stage.stage}>
              <polygon
                points={`${xTopoEsq},${yTopo} ${xTopoDir},${yTopo} ${xBaseDir},${yBase} ${xBaseEsq},${yBase}`}
                fill="var(--accent-muted)"
                fillOpacity={opacidade}
              />
              <text
                x={CHART_WIDTH / 2}
                y={yTopo + BAND_HEIGHT / 2 - 8}
                textAnchor="middle"
                dominantBaseline="middle"
                style={{ ...LABEL_TEXT_STYLE, fontSize: 12, fontWeight: 600 }}
              >
                {stage.stage}
              </text>
              <text
                x={CHART_WIDTH / 2}
                y={yTopo + BAND_HEIGHT / 2 + 14}
                textAnchor="middle"
                dominantBaseline="middle"
                style={{ ...LABEL_TEXT_STYLE, fontSize: 20, fontWeight: 700 }}
              >
                {stage.value}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
