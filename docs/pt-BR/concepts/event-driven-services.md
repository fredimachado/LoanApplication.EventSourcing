# Serviços que reagem a eventos

::: tip Em resumo
Os quatro serviços nunca chamam uns aos outros. Cada um observa no KurrentDB o evento que lhe interessa, faz a sua etapa
e acrescenta um evento novo, e o serviço seguinte reage a esse. Esta página explica esse estilo, compara com chamadas
diretas e com um coordenador central, e diz o que o exemplo ganha e perde com ele.
:::

## Ninguém telefona para ninguém {#nobody-phones-anybody}

Pense em dois jeitos de tocar o setor de empréstimos.

No primeiro, a recepção telefona para o setor de crédito a cada pedido novo e espera na linha. Quando o score chega, a
recepção telefona para a mesa de decisão e espera de novo. Se o setor de crédito saiu para almoçar, o solicitante fica
no balcão até alguém atender.

No segundo, ninguém telefona. Uma folha nova entra na [pasta](/pt-BR/concepts/event-sourcing), e o arquivo coloca um
cartão sobre ela na bandeja de cada setor que quer aquele tipo de folha. O setor de crédito esvazia a bandeja quando
está lá e acrescenta a própria folha. Essa folha coloca um cartão na bandeja da mesa de decisão. Se alguém está
almoçando, os cartões esperam.

O exemplo funciona do segundo jeito. Isso se chama **orientado a eventos** (event-driven): um programa anuncia o que
aconteceu, e outros programas decidem por conta própria o que fazer com isso.

## A corrente neste exemplo {#the-chain-in-this-sample}

```mermaid
flowchart TB
  A["Automated Applicants<br/>ou Simulate application"] -- "LoanRequested" --> K1[("KurrentDB")]
  K1 -- "$et-LoanRequested" --> C["Credit Check"]
  C -- "CreditChecked" --> K2[("KurrentDB")]
  K2 -- "$et-CreditChecked" --> D["Decision Engine"]
  D -- "LoanApproved, LoanDenied<br/>ou ManualApprovalRequired" --> K3[("KurrentDB")]
  K3 -- "todo stream loanRequest-" --> U["Underwriting"]
  U -- "LoanApproved ou LoanDenied<br/>por uma pessoa" --> K3
```

As três caixas KurrentDB são o mesmo banco, desenhado três vezes para deixar as setas curtas. Olhe para o Credit Check
ou para o Decision Engine e você vê os mesmos três passos: receber um evento, fazer um trabalho, acrescentar um evento.

Esta é essa forma no Credit Check. O método `CheckCreditScore` dele é chamado para cada evento:

```csharp
var @event = resolvedEvent.Deserialize<LoanRequested>();

var randomCreditScore = Random.Shared.Next(1, 10); // Credit score between 1 and 9
var creditChecked = new CreditChecked(@event.Id, randomCreditScore, @event.Customer.NationalId, DateTimeOffset.UtcNow);

await _kurrentDBClient.AppendToStreamAsync(
    $"loanRequest-{@event.Id:N}",
    StreamState.StreamRevision(resolvedEvent.Event.EventNumber),
    [creditChecked.Serialize()],
    cancellationToken: cancellationToken);
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs)

Nada aqui menciona o Decision Engine. Não há endereço, nem cliente HTTP, nem configuração com o nome dele. O Credit Check
rodaria exatamente igual se o Decision Engine não existisse, ou se mais cinco serviços escutassem `CreditChecked`.

## Três jeitos de ligar serviços {#three-ways-to-connect-services}

| | Chamadas diretas | Um coordenador | Reagir a eventos |
|---|---|---|---|
| Quem conhece o processo inteiro | O primeiro serviço, ou ninguém | O coordenador | Ninguém |
| Se um serviço está fora do ar | Quem chama falha ou espera | O coordenador tenta de novo | Os eventos dele esperam |
| Acrescentar um ouvinte | Mude quem chama | Mude o coordenador | Não mude nada |
| Receber uma resposta | Na hora | Na hora ou depois | Depois, como outro evento |

O terceiro estilo costuma ser chamado de
[coreografia](https://learn.microsoft.com/azure/architecture/patterns/choreography): dançarinos que sabem, cada um, a
hora de se mover, sem ninguém ditando os passos. O segundo se chama **orquestração**, por causa do maestro.

Um coordenador para este exemplo seria um serviço que diz "Credit Check, dê um score a este", espera, e depois diz
"Decision Engine, decida". Ele teria o processo num arquivo só, e também seria o único programa do qual tudo depende.

## O que o exemplo ganha {#what-the-sample-gains}

- **Um serviço pode se ausentar.** Pare o Credit Check e pedidos novos continuam sendo aceitos. Os eventos deles esperam
  no KurrentDB, e o Credit Check cuida deles quando volta. Isso vale até se ele nunca rodou antes, porque a sua
  [assinatura](/pt-BR/concepts/persistent-subscriptions) começa no primeiro evento.
- **Cada serviço é pequeno.** O Decision Engine é uma classe curta com três regras. Ele não sabe nada de nomes, de
  valores de empréstimo nem de navegadores.
- **Um ouvinte novo não incomoda ninguém.** O Underwriting poderia ser apagado e escrito de novo, ou um segundo leitor
  poderia entrar para fazer estatísticas, e nenhum outro serviço mudaria.
- **A conversa fica registrada.** As mensagens entre os serviços são os eventos no stream. Você pode ler as de ontem.

## O que o exemplo perde {#what-the-sample-loses}

- **Nenhum arquivo mostra o processo.** "Um score 5 ou 6 vai para uma pessoa" está no Decision Engine, e "uma pessoa pode
  aprovar" está na aplicação web. Para ver a corrente inteira, você lê todos os serviços, ou uma página como esta.
- **Ninguém percebe o silêncio.** Se o Credit Check nunca responde, nenhuma chamada falha, porque não houve chamada. O
  pedido só fica em Submitted. Nenhum temporizador no exemplo procura por isso. Veja
  [Pedidos que ninguém decide](/pt-BR/beyond/deadlines) e
  [O que vigiar em produção](/pt-BR/beyond/monitoring).
- **As respostas chegam depois.** Quem pede um empréstimo não recebe a decisão na mesma resposta.
  [Consistência eventual](/pt-BR/concepts/consistency) mostra como as telas lidam com isso.
- **Todos compartilham o formato do evento.** Os serviços não se conhecem, mas todos conhecem `LoanRequested`. Mude-o e
  você muda algo para cada leitor.

::: details O event store é a única ligação, e isso é uma escolha
Os quatro serviços se conectam ao mesmo KurrentDB e compartilham um projeto C#, o
[`Shared`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/src/LoanApplication.EventSourcing.Shared),
com as classes de evento. Então um stream tem vários escritores: os solicitantes, o Credit Check, o Decision Engine e a
aplicação web acrescentam todos em `loanRequest-<id>`.

Isso é fácil de acompanhar e bom para um exemplo. Num sistema maior, com várias equipes, vira um problema, porque a
forma como um serviço guarda os seus dados passa a ser um contrato com todos. Sistemas assim costumam manter privados os
eventos de cada serviço e enviar mensagens separadas entre os serviços.
[Quando usar um message broker](/pt-BR/beyond/message-brokers) descreve esse passo.
:::

::: details Quanto um evento deve carregar?
O Decision Engine só precisa do score, e `CreditChecked` o carrega. Ninguém precisa chamar o Credit Check para
perguntar. Martin Fowler chama isso de
[event-carried state transfer](https://martinfowler.com/articles/201701-event-driven.html). O outro extremo é um aviso
sem dados, "algo mudou no pedido 17", depois do qual cada ouvinte precisa voltar e perguntar.

Carregar os dados mantém os serviços independentes. Também espalha cópias: o documento de identidade em `CreditChecked`
está lá, embora nenhum leitor o use.
:::

::: details Quando um coordenador é a melhor escolha
Reagir a eventos combina com uma linha curta de etapas como esta. Um coordenador se justifica quando o processo tem
ramos que precisam se juntar de novo, quando uma falha tardia precisa desfazer etapas anteriores, ou quando as pessoas
vivem perguntando "onde está meu pedido agora, e o que ele está esperando?". Ele também pode trabalhar com eventos. Só
acrescenta um serviço cujo próprio stream registra o processo.
:::

<div class="deeper">

**Para ir mais fundo:** [Assinaturas persistentes](/pt-BR/concepts/persistent-subscriptions) explica as bandejas que
guardam os eventos de cada worker, e [Acompanhe um pedido](/pt-BR/guide/follow-an-application) percorre a corrente passo
a passo.

</div>

## Saiba mais {#learn-more}

- Microsoft, [Padrão Choreography](https://learn.microsoft.com/azure/architecture/patterns/choreography)
- Martin Fowler, [What do you mean by "Event-Driven"?](https://martinfowler.com/articles/201701-event-driven.html)
