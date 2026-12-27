# Event sourcing

::: tip Em resumo
O Loan Application nunca guarda "este pedido foi aprovado". Ele guarda o que aconteceu com o pedido, como uma lista de
eventos, e calcula o status a partir dessa lista. Isso se chama event sourcing. Esta página explica a ideia, compara
com uma tabela atualizada no lugar e diz quanto isso custa e quando não usar.
:::

## A pasta de papel {#the-paper-folder}

Imagine um banco que guarda cada pedido de empréstimo numa pasta de papel. Quando Olivia Harper pede um empréstimo, um
atendente abre uma pasta e coloca a primeira folha: "2 de dezembro, Olivia pediu 12.500 dólares". O setor de crédito
acrescenta uma folha com o score, 6. Outra folha diz que o score não é claro o bastante, então uma pessoa precisa
decidir. Um dia depois, a analista de crédito acrescenta a última: "Aprovado por Jane, documentos conferidos".

O banco tem uma regra. A equipe só acrescenta folhas com data. Ninguém apaga, troca ou tira uma folha.

Ninguém escreve "status: aprovado" na capa também. Para saber em que pé está o pedido, você lê as folhas da primeira à
última.

O [event sourcing](https://learn.microsoft.com/azure/architecture/patterns/event-sourcing) constrói software assim. Cada
folha é um **evento**, um fato sobre algo que já aconteceu. A pasta é um **stream**, a lista ordenada de eventos de um
pedido. Os eventos são o registro da verdade, e todo o resto é calculado a partir deles. Um extrato bancário faz o
mesmo: ele lista os depósitos e as retiradas, e o saldo é a soma deles.

## Uma linha ou uma lista de eventos {#a-row-or-a-list-of-events}

A maioria dos programas mantém uma linha por pedido e a atualiza. Depois da decisão de Jane, a linha poderia ser assim:

| Solicitante | Valor | Score | Status |
|---|---|---|---|
| Olivia Harper | 12.500 | 6 | Aprovado |

Cada atualização escreveu por cima do que havia antes. Este é o mesmo pedido como eventos:

| Número | Evento | O que ele diz |
|---|---|---|
| 0 | `LoanRequested` | Olivia Harper pediu 12.500 |
| 1 | `CreditChecked` | O score é 6 |
| 2 | `ManualApprovalRequired` | Um score 6 precisa de uma pessoa |
| 3 | `LoanApproved` | Jane aprovou: "Documentos conferidos" |

Os dois sabem dizer o status. A diferença aparece quando alguém pergunta outra coisa:

| Pergunta | A linha | Os eventos |
|---|---|---|
| Foi aprovado? | Sim | Sim, o último evento diz isso |
| Foram as regras ou uma pessoa que aprovou? | Só se alguém criou uma coluna para isso | `LoanApproved` diz `Manual`, e por quem |
| Quanto tempo esperou por uma pessoa? | Perdido, a menos que alguém tenha previsto | O tempo entre os eventos 2 e 3 |
| O status já foi outro? | Perdido | Leia a lista |

A linha responde às perguntas em que quem a projetou pensou. Os eventos respondem também às que ninguém tinha feito
ainda.

## Os eventos deste exemplo {#the-events-in-this-sample}

O exemplo inteiro funciona com cinco eventos. Cada um é um pequeno
[record](https://learn.microsoft.com/dotnet/csharp/language-reference/builtin-types/record) de C#, como este:

```csharp
public record CreditChecked(Guid Id, int Score, string NationalId, DateTimeOffset Timestamp) : IEvent;
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/Events/CreditChecked.cs)

| Evento | Escrito por | Significa |
|---|---|---|
| `LoanRequested` | Automated Applicants, ou o botão "Simulate application" do Underwriting | Alguém pediu um empréstimo |
| `CreditChecked` | Credit Check | O score é conhecido |
| `LoanApproved` | Decision Engine ou um analista de crédito | A resposta é sim |
| `LoanDenied` | Decision Engine ou um analista de crédito | A resposta é não |
| `ManualApprovalRequired` | Decision Engine | As regras não conseguem decidir, uma pessoa precisa |

O nome de um evento fica no passado, em inglês, porque ele já aconteceu. Você pode discordar dele, mas não pode
desfazê-lo. Só pode acrescentar um evento depois. Nada neste repositório altera ou apaga um evento guardado. Com
eventos, os serviços só fazem duas coisas: acrescentar e ler.

Os eventos ficam no [KurrentDB](https://docs.kurrent.io/), um banco de dados feito para streams de eventos. Antes ele se
chamava EventStoreDB.

## O estado atual é calculado {#the-current-state-is-worked-out}

Para descobrir o estado de um pedido, comece do nada e aplique cada evento em ordem:

```mermaid
flowchart TB
  N(["Nada ainda"]) -- "LoanRequested" --> S["Submitted: enviado"]
  S -- "CreditChecked" --> C["Credit checked: score 6"]
  C -- "ManualApprovalRequired" --> P["Needs review: precisa de análise"]
  P -- "LoanApproved" --> A["Approved: aprovado por Jane"]
```

Isso se chama **reproduzir** os eventos (replay). Neste exemplo, só o Underwriting, a aplicação web, faz isso. Toda vez
que inicia, ele lê todos os eventos de todos os pedidos e reconstrói a lista na memória. Pare e inicie de novo, e a
mesma lista volta, porque a lista nunca foi a verdade, só um resultado.
[Modelos de leitura e projeções](/pt-BR/concepts/read-models) mostra a função que faz isso.

Credit Check e Decision Engine nunca reproduzem nada. Cada um reage a um evento, e esse evento já traz o que ele
precisa. O Decision Engine lê o score em `CreditChecked` e não olha o resto do stream.

::: details Se você conhece agregados: por que este exemplo não tem nenhum
Muitos sistemas com event sourcing carregam um [agregado](https://martinfowler.com/bliki/DDD_Aggregate.html): um objeto
que reproduz o próprio stream, confere uma regra contra o resultado e produz eventos novos. Este exemplo pula essa
etapa.

- Os dois workers decidem com o evento que têm em mãos. A revisão esperada que eles enviam junto garante que nada mais
  aconteceu com o pedido desde aquele evento. Veja [Versões e conflitos](/pt-BR/concepts/concurrency).
- A aplicação web decide com a visão que tem na memória, montada a partir dos mesmos eventos, e protege a escrita do
  mesmo jeito.

Isso funciona porque o processo é uma linha curta, com uma etapa depois da outra. Quando uma regra precisa de vários
eventos anteriores, carregue o stream e reproduza-o antes de decidir.
:::

## O que você ganha {#what-you-get}

- **O histórico são os dados.** O painel de detalhes de um pedido lista os eventos dele. Ninguém precisou escrever um
  log de auditoria separado, e ele não pode discordar dos dados, porque ele é os dados.
- **Visões novas de fatos antigos.** Um relatório novo pode começar do primeiro evento já guardado, como se sempre
  tivesse existido.
- **Algo a que reagir.** Um evento guardado também é um sinal. Os serviços aqui trabalham juntos apenas
  [reagindo aos eventos uns dos outros](/pt-BR/concepts/event-driven-services).

## Quanto custa {#what-it-costs}

- **Você não consulta streams como uma tabela.** "Mostre todo pedido que espera por uma pessoa" exige um
  [modelo de leitura](/pt-BR/concepts/read-models), uma segunda forma dos dados que você precisa construir e manter em
  dia.
- **O modelo de leitura atrasa.** Ele fica sabendo de um evento um instante depois que o evento foi guardado. Veja
  [Consistência eventual](/pt-BR/concepts/consistency).
- **Eventos guardados são para sempre.** O código escrito no ano que vem ainda precisa ler os eventos de hoje. Veja
  [Mudar eventos](/pt-BR/beyond/changing-events).
- **Os dados pessoais também ficam.** `LoanRequested` guarda um nome, um endereço e um documento de identidade, num log
  feito para nunca esquecer. Veja [Dados pessoais num log de eventos](/pt-BR/beyond/personal-data).
- **As pessoas precisam aprender.** Quem acaba de entrar na equipe sabe atualizar uma linha. Este jeito de trabalhar
  leva mais tempo para aprender.

## Quando não usar {#when-not-to-use-it}

Use uma tabela comum quando só o último valor importa: as configurações de um usuário, a descrição de um produto, uma
lista de agências. Se você só precisa saber quem mudou o quê, uma tabela mais uma tabela de histórico costuma bastar.

O event sourcing se paga onde as pessoas perguntam "como isso ficou assim?" e a resposta importa. Empréstimos,
pagamentos, sinistros de seguro e movimentos de estoque são casos típicos. Ele também é uma escolha para uma parte do
sistema. O processo de empréstimo pode usar event sourcing enquanto a lista de agências ao lado é uma tabela.

::: details Event sourcing e orientado a eventos são duas escolhas diferentes
**Event sourcing** trata de armazenamento: os eventos são a forma como você guarda os dados. **Orientado a eventos**
(event-driven) trata de comunicação: programas reagem a eventos em vez de chamar uns aos outros. Você pode ter um sem o
outro. Um serviço pode guardar linhas e mesmo assim publicar eventos, e um único programa pode usar event sourcing sem
ninguém escutando.

Este exemplo faz as duas coisas com os mesmos eventos e o mesmo banco, o que o mantém pequeno.
[Quando usar um message broker](/pt-BR/beyond/message-brokers) explica por que sistemas maiores separam as duas.
:::

<div class="deeper">

**Para ir mais fundo:** [Streams e a ordem dos eventos](/pt-BR/concepts/streams) olha dentro da pasta, e
[Como um evento é guardado](/pt-BR/concepts/storing-events) mostra o que uma folha traz.

</div>

## Saiba mais {#learn-more}

- Martin Fowler, [Event Sourcing](https://martinfowler.com/eaaDev/EventSourcing.html)
- Microsoft, [Padrão Event Sourcing](https://learn.microsoft.com/azure/architecture/patterns/event-sourcing)
- KurrentDB, [Event streams](https://docs.kurrent.io/server/v26.1/features/streams.html)
