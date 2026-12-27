# O que vigiar em produção

::: tip Em resumo
Neste sistema, uma falha é quase sempre silenciosa. Nenhuma página quebra, nenhum erro chega ao visitante, os pedidos só
param de andar. Então vigie o trabalho que espera: eventos que um worker não tratou, eventos estacionados e pedidos em
análise manual que envelhecem. O exemplo tem logs, traces e health checks simples, mas nenhum alerta, e os health checks
não percebem eventos estacionados.
:::

## Contar pastas, não luzes {#counting-folders-not-lights}

Quem gerencia e quer saber se a mesa de crédito está funcionando pode olhar pela janela: a luz está acesa, há alguém
sentado. Isso diz pouco. A pessoa pode estar olhando para uma bandeja vazia enquanto as pastas se acumulam do lado de fora
da porta, porque o mensageiro parou de vir.

É melhor contar. Quantas pastas esperam? Há quanto tempo a mais antiga espera? Quantas estão na bandeja de problemas?
Esses números mostram todo tipo de problema, inclusive o que ninguém imaginou.

## O que o exemplo tem hoje {#what-the-sample-has-today}

- **Logs, métricas e traces** vão para o painel do Aspire enquanto você roda o exemplo na sua máquina, configurados pelos
  [service defaults](/pt-BR/services/apphost) compartilhados. [Observabilidade](/pt-BR/concepts/observability) explica os
  três.
- **Health checks.** A aplicação web e os dois workers respondem em `/health`, que inclui uma verificação de que dá para
  ler do KurrentDB.
- **Nada que chame uma pessoa.** Ninguém fica sabendo de um erro se não for olhar.

::: warning Um worker saudável pode estar falhando em todos os eventos
`/health` só pergunta "consigo ler do KurrentDB?". Suponha que uma versão nova do Credit Check não consiga mais ler os
eventos guardados. Ela os [estaciona](/pt-BR/operations/parked-events) um depois do outro. O programa está de pé, a
verificação está verde, e nenhum pedido recebe um score.
:::

## Os números que importam {#the-numbers-that-matter}

| Vigie | Por quê | Alerte quando |
|---|---|---|
| Conexões por grupo | Um worker parado ou que não alcança o KurrentDB não está conectado | Fica em 0 por alguns minutos |
| Eventos em espera por grupo | O worker está parado ou lento demais | Cresce por vários minutos |
| Eventos estacionados por grupo | Cada um é um pedido que pode estar preso | Passa de 0 |
| Idade do pedido mais antigo em análise manual | Um solicitante espera por uma pessoa | Passa do prazo do próprio banco |
| Pedidos sem decisão e sem encaminhamento | O número único que cobre todo defeito dos workers | Algum tem mais de alguns minutos |

A última linha é a melhor para começar. Ela não quer saber por que um pedido parou. Um sistema saudável dá um score e
decide em segundos, então um pedido que ainda está em **Submitted** ou **Credit checked** depois de cinco minutos é um
problema, seja qual for a causa.

## De onde vêm os números {#where-the-numbers-come-from}

### KurrentDB {#kurrentdb}

O KurrentDB publica os próprios números em `/metrics`, no formato do [Prometheus](https://prometheus.io/), uma ferramenta
comum que coleta números ao longo do tempo. Enquanto o AppHost roda, isso é `http://localhost:32113/metrics`. Estas são as
úteis para os dois grupos:

| Métrica | Diz |
|---|---|
| `kurrentdb_persistent_sub_connections` | Quantos workers estão conectados |
| `kurrentdb_persistent_sub_parked_messages` | Quantos eventos estão estacionados |
| `kurrentdb_persistent_sub_oldest_parked_message_seconds` | Há quanto tempo o mais antigo está estacionado |
| `kurrentdb_persistent_sub_last_known_event_number` | O evento mais novo do stream |
| `kurrentdb_persistent_sub_checkpointed_event_number` | A posição que o grupo salvou |

Com elas, as três primeiras linhas da tabela acima não precisam de código novo.

::: details Mais fundo: por que "em espera" não é simplesmente o mais novo menos o salvo
A diferença entre as duas últimas métricas é o **atraso** (lag), quanto um grupo está para trás. Mas um grupo só salva a
posição depois de pelo menos 10 eventos tratados. Com pouco movimento, um atraso de até 9 é normal mesmo quando está tudo
feito. Então um alerta sobre o atraso precisa de um limite bem acima de 10, ou de olhar se ele continua crescendo. Para um
sistema tão quieto quanto este, a idade do pedido mais antigo sem score é o sinal mais claro.
:::

### A aplicação web {#the-web-app}

A aplicação web tem todos os pedidos na memória, com o status e a hora do último evento de cada um. Ela poderia publicar
as duas últimas linhas da tabela como métricas:

::: warning Não foi construído
Este esboço não está no repositório. Um
[gauge](https://learn.microsoft.com/dotnet/core/diagnostics/metrics-instrumentation) é uma métrica que informa o valor
atual sempre que alguém pergunta.
:::

```csharp
public sealed class ApplicationMetrics
{
    public const string MeterName = "LoanApplication.Underwriting";

    public ApplicationMetrics(LoanApplicationStore store, IMeterFactory meters)
    {
        var meter = meters.Create(MeterName);
        meter.CreateObservableGauge("loan.referrals.oldest_age",
            () => OldestAge(store, ApplicationStatus.PendingManualReview), unit: "s");
        meter.CreateObservableGauge("loan.unfinished.oldest_age",
            () => OldestAge(store, ApplicationStatus.Submitted, ApplicationStatus.CreditChecked),
            unit: "s");
    }

    private static double OldestAge(LoanApplicationStore store,
        params ApplicationStatus[] statuses) =>
        store.GetAll()
            .Where(a => statuses.Contains(a.Status))
            .Select(a => (DateTimeOffset.UtcNow - a.LastUpdatedAt).TotalSeconds)
            .DefaultIfEmpty(0)
            .Max();
}
```

No `Program.cs` da aplicação web, você registraria a classe com `AddSingleton` e a pediria uma vez depois de
`builder.Build()`, porque os gauges só existem depois que a classe é criada. Esta chamada os envia junto com as outras
métricas: `builder.Services.AddOpenTelemetry().WithMetrics(m => m.AddMeter(ApplicationMetrics.MeterName))`.

Os números não contêm nomes nem ids. Mantenha assim: métricas costumam ficar guardadas
onde muita gente consegue vê-las.

## Health checks que dizem a verdade {#health-checks-that-tell-the-truth}

Um check de **readiness** responde "este programa consegue fazer o trabalho dele agora?", e um check de **liveness**
responde "ele travou, e um reinício ajudaria?". Para um worker, "consigo ler do KurrentDB" não basta para o primeiro. A
resposta honesta é "estou com a assinatura ativa, e os meus últimos eventos deram certo".

Isso é fácil de acrescentar no laço que os dois workers compartilham. Ele lembraria quando a assinatura é confirmada,
quando ela cai e quando um evento é estacionado, e um health check informaria isso. O worker já
[assina de novo sozinho](/pt-BR/operations/failures) depois de uma queda de conexão. O check mostraria os momentos em que
isso não funciona, e os momentos em que ele está conectado e mesmo assim não consegue fazer nada.

Não deixe o check de liveness depender de o KurrentDB estar de pé. Se o KurrentDB fica fora por dez minutos, reiniciar a
aplicação web várias vezes não ajuda. Só joga fora a lista que ela ainda poderia mostrar.

## Alertas que as pessoas levam a sério {#alerts-people-take-seriously}

Um alerta é uma promessa de que alguém precisa agir. Se ele toca por coisas que se resolvem sozinhas, as pessoas param de
olhar, e o importante se perde. Para cada alerta, escreva o que ele significa e o que fazer. Para este sistema, seria
curto:

- Eventos estacionados: siga [Eventos estacionados](/pt-BR/operations/parked-events).
- Nenhuma conexão, ou pedidos que ficam em **Submitted** ou **Credit checked**: confira se o worker e o KurrentDB estão
  rodando e depois leia o log do worker. Um worker que está rodando se reconecta sozinho.
- Pedido antigo em análise manual: avise a equipe de analistas, não quem cuida dos servidores.

E vigie o log, mas não alerte a cada linha no nível Error. Quando o KurrentDB fica fora por um minuto, os workers e a
aplicação web registram "dropped; resubscribing" a cada poucos segundos, e depois tudo continua sozinho. A linha que
precisa de uma pessoa é "Failed to handle event".

## O que este projeto acrescentaria primeiro {#what-this-project-would-add-first}

1. Um alerta sobre `kurrentdb_persistent_sub_connections` e `kurrentdb_persistent_sub_parked_messages`. Isso não precisa
   de código novo.
2. Um health check que saiba se um worker está com a assinatura ativa e se os últimos eventos dele deram certo.
3. A idade do pedido mais antigo sem decisão e sem encaminhamento, e do mais antigo em análise manual, como métricas.

## Saiba mais {#learn-more}

- KurrentDB, [Metrics](https://docs.kurrent.io/server/v26.1/diagnostics/metrics.html)
- Microsoft, [Health checks in ASP.NET Core](https://learn.microsoft.com/aspnet/core/host-and-deploy/health-checks)
- Google SRE book, [Monitoring Distributed Systems](https://sre.google/sre-book/monitoring-distributed-systems/)
