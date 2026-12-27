# Observabilidade

::: tip Em resumo
Observabilidade significa que um programa em execução conta o bastante para responder, de fora, a perguntas sobre ele. Os
serviços aqui enviam logs, métricas e traces com OpenTelemetry, e todos menos o Automated Applicants respondem a uma
verificação de saúde. Esta página mostra para que serve cada uma das quatro coisas, o que o projeto compartilhado
`ServiceDefaults` prepara e o que você não verá: um único trace para um pedido inteiro, e quanto trabalho está esperando.
:::

## Anotações, contagens e uma ficha de acompanhamento {#notes-counts-and-a-tracking-slip}

A gerência do banco não consegue ficar atrás de cada funcionário. Para saber como vai o dia, há quatro ferramentas simples:

- **Anotações.** Cada um escreve o que faz: "14:02, verifiquei o crédito de Olivia, score 6". Isso é um **log**.
- **Contagens.** Quantas pastas entraram nesta hora, quanto tempo as pessoas esperam em média. Isso são **métricas**.
- **Uma ficha de acompanhamento** presa a uma pasta. Cada mesa carimba a hora de entrada e a de saída. Depois você vê onde a
  pasta passou o dia. Isso é um **trace** (rastro).
- **Uma pergunta rápida** pela porta: "Tudo bem aí dentro?" Isso é uma **verificação de saúde** (health check).

| Pergunta | Olhe |
|---|---|
| Há algo errado? | Métricas, saúde |
| Onde está lento, ou onde parou? | Traces |
| O que aconteceu exatamente? | Logs |

## O que todo serviço recebe {#what-every-service-gets}

O [OpenTelemetry](https://opentelemetry.io/docs/what-is-opentelemetry/) é um padrão aberto para logs, métricas e traces. Os
programas os escrevem num formato só, e qualquer ferramenta que conheça o formato consegue mostrá-los. O exemplo o prepara
uma vez, no projeto `ServiceDefaults`, e cada serviço chama um método, `AddServiceDefaults()`:

```csharp
builder.Services.AddOpenTelemetry()
    .WithMetrics(metrics =>
    {
        metrics.AddAspNetCoreInstrumentation()
            .AddHttpClientInstrumentation()
            .AddRuntimeInstrumentation();
    })
    .WithTracing(tracing =>
    {
        tracing.AddSource(builder.Environment.ApplicationName)
            .AddAspNetCoreInstrumentation()
            // ...
            .AddHttpClientInstrumentation();
    });
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.ServiceDefaults/Extensions.cs)

**Instrumentação** é código que mede algo para você. Essas linhas ligam o que o .NET e as suas bibliotecas já oferecem:
requisições HTTP que entram e saem, memória, coleta de lixo. O cliente do KurrentDB acrescenta os próprios traces, que
`AddKurrentDBClient` liga no `Program.cs` de cada serviço.

Os dados só são enviados a algum lugar se a configuração `OTEL_EXPORTER_OTLP_ENDPOINT` tiver um endereço. O Aspire a define
quando inicia os serviços, então tudo chega ao painel do Aspire. Num deploy, você mesmo a define, ou os serviços não enviam
nada.

## Logs com nomes dentro {#logs-with-names-in-them}

```csharp
_logger.LogInformation("Credit checked for '{EventId}' with score '{CreditScore}'.", creditChecked.Id, creditChecked.Score);
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs)

Isso não é um texto com valores colados. Os nomes entre chaves são guardados ao lado da mensagem, como campos, então uma
ferramenta consegue achar todas as linhas com `CreditScore` 5, ou tudo sobre um `EventId`. Isso se chama **log
estruturado**. Aqui, `EventId` é o id do pedido, não o do evento. Nem toda etapa deixa uma linha assim: o Decision Engine
não escreve nada quando decide.

::: details Três coisas a saber sobre o log
- **Um score no log é um score guardado.** O Credit Check escreve a linha acima depois da escrita no stream. Se essa
  escrita for [recusada](/pt-BR/concepts/delivery), a linha não aparece. Se os dois discordarem, por exemplo porque o
  programa parou logo depois da escrita, acredite no stream.
- **Os problemas são registrados com o stream, não com o pedido.** As linhas "Failed to handle event…" e "…was already
  handled." vêm de um código que os dois workers compartilham. Ele não conhece pedidos, então escreve o número do evento
  e o nome do stream dele. O nome contém o id do pedido, mas sem os hifens.
- **O log guarda ids, não pessoas.** O Automated Applicants escreve só o id de cada `LoanRequested`, sem o nome, o endereço
  ou o documento de identidade. Logs são copiados para muitos lugares e são difíceis de limpar, então os dados pessoais
  ficam de fora. Veja [Dados pessoais num log de eventos](/pt-BR/beyond/personal-data).
:::

## Traces: uma viagem, e onde ela termina {#traces-one-trip-and-where-it-ends}

Um **trace** é o registro de um trabalho que passa por vários programas. Ele é feito de **spans**, cada um com começo, fim e
geralmente um pai. Para ligar spans em dois programas, o primeiro precisa passar o seu id de trace ao segundo.

Entre serviços web, o id viaja num cabeçalho HTTP. Aqui os serviços não se chamam, então o id viaja com o evento. Quando um
serviço acrescenta um evento, o cliente do KurrentDB escreve `$traceId` e `$spanId` nos
[metadados](/pt-BR/concepts/storing-events) dele. Quando outro serviço recebe esse evento, o cliente os lê e acrescenta um
span ao mesmo trace.

Para um pedido feito com o botão "Simulate application", o resultado é este:

```mermaid
flowchart TB
  subgraph T1["Trace 1"]
    direction LR
    A["POST simulate"] --> B["Escrita de LoanRequested"]
    B --> C["Recebido pelo Credit Check"]
    B --> D["Recebido pelo Underwriting"]
  end
  subgraph T2["Trace 2"]
    direction LR
    E["Escrita de CreditChecked"] --> F["Recebido pelo Decision Engine"]
    E --> G["Recebido pelo Underwriting"]
  end
  subgraph T3["Trace 3"]
    direction LR
    H["Escrita da decisão"] --> I["Recebido pelo Underwriting"]
  end
  T1 ~~~ T2 ~~~ T3
```

Um pedido de empréstimo são três traces, e não um. Se uma pessoa precisa decidir, a requisição dela cria um quarto. O span
"recebido" marca um instante. Ele termina antes de o código do worker rodar, então, quando o Credit Check acrescenta o
score um pouco depois, nenhum trace está ativo, e o cliente começa um novo.

Ainda dá para acompanhar um pedido por tudo isso. O id dele está na linha de log do Credit Check e no nome do stream em
cada span de escrita. É uma busca em vez de um clique. Atenção às duas grafias: os logs escrevem o id com hifens, o nome do
stream sem.

::: details Transformar isso num trace só
Um worker poderia iniciar o próprio span em volta do seu trabalho, com o id de trace do evento como pai. A escrita dentro
dele entraria então no mesmo trace. O `ServiceDefaults` já escuta spans de uma fonte com o nome do programa, então algumas
linhas no começo do handler bastariam. O repositório não as tem.

Nem sempre se quer isso. Um analista pode decidir três dias depois, e um trace que dura três dias é difícil de ler na
maioria das ferramentas. Uma resposta comum é um trace novo com um
[link](https://opentelemetry.io/docs/concepts/signals/traces/#span-links) de volta para o antigo.
:::

::: details Traces antigos podem crescer quando a aplicação web inicia
O Underwriting lê todos os eventos de novo a cada início. O cliente acrescenta um span "recebido" para cada um, no trace de
onde o evento veio. Então um reinício pode acrescentar spans a traces da semana passada. Se um trace parecer ter uma última
etapa muito atrasada, veja se não é só um replay.
:::

## Verificações de saúde {#health-checks}

Uma [verificação de saúde](https://learn.microsoft.com/aspnet/core/host-and-deploy/health-checks) é um endereço que responde
"estou bem?". Há dois, porque há duas perguntas:

| Endereço | Pergunta | Falha quando |
|---|---|---|
| `/health` | Este serviço consegue trabalhar? | O KurrentDB não pode ser alcançado |
| `/alive` | O programa ainda responde? | Ele travou ou sumiu |

`/health` roda todas as verificações, inclusive uma que `AddKurrentDBClient` registra e que lê do KurrentDB. `/alive` roda só
a mais simples e existe apenas em desenvolvimento.

As duas são separadas por um motivo. Se o KurrentDB está fora do ar, reiniciar o Credit Check não ajuda. Uma ferramenta que
reinicia tudo o que falha em `/health` reiniciaria programas saudáveis sem parar. "Não está pronto" deve parar o tráfego, e
só "não está vivo" deve causar um reinício.

O Automated Applicants não tem nenhum dos dois endereços. Ele não tem servidor web e termina sozinho depois de quatro
pedidos.

::: warning Atenção: saudável não é o mesmo que funcionando
A verificação de saúde de um worker só pergunta se o KurrentDB responde. Se o worker não consegue ler os seus eventos e
[estaciona](/pt-BR/operations/parked-events) um depois do outro, ela continua dizendo "Healthy", enquanto os pedidos ficam
parados. O único sinal do problema é um erro no log para cada um deles, "Failed to handle event".
:::

::: details O que uma verificação melhor perguntaria
Ela perguntaria pelo trabalho, e não pela conexão. Um worker poderia lembrar num campo quando tratou um evento sem erro
pela última vez e informar "Unhealthy" quando vários seguidos falharem.

Melhor ainda é olhar o resultado de fora: quantos eventos esperam no grupo, quantos estão estacionados, que idade tem o
pedido mais antigo sem decisão? Esses números mostram um problema seja qual for a causa. O exemplo não tem nenhum deles.
[O que vigiar em produção](/pt-BR/beyond/monitoring) mostra onde obtê-los.
:::

<div class="deeper">

**Para ir mais fundo:** [Olhe por dentro](/pt-BR/run/look-inside) mostra onde encontrar tudo isso no painel do Aspire e no
KurrentDB, e [AppHost e service defaults](/pt-BR/services/apphost) percorre a configuração.

</div>

## Saiba mais {#learn-more}

- OpenTelemetry, [What is OpenTelemetry?](https://opentelemetry.io/docs/what-is-opentelemetry/)
- Microsoft, [Rastreamento distribuído no .NET](https://learn.microsoft.com/dotnet/core/diagnostics/distributed-tracing)
- KurrentDB, [Observabilidade no cliente .NET](https://docs.kurrent.io/clients/dotnet/v1.4/observability.html)
