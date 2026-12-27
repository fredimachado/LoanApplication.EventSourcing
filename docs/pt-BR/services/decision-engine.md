# Decision Engine

::: tip Em resumo
O Decision Engine lê cada score de crédito e registra uma de três respostas: aprovado, negado ou "uma pessoa precisa
olhar isto". A regra são duas comparações num só método. O resto do programa é igual ao Credit Check, então esta página
se concentra na regra, nos limites dela e nos poucos pontos em que os dois programas diferem.
:::

## Uma regra que o banco escreveu uma vez {#a-rule-the-bank-wrote-down-once}

Algumas decisões do banco não precisam de discussão. Um score muito bom é aprovado, um ruim é negado, e só as pastas do
meio vão para um analista de crédito, a pessoa que avalia os pedidos de empréstimo. O banco escreveu essa regra num
cartão. Um funcionário com o cartão consegue cuidar sozinho da maior parte das pastas.

O Decision Engine é o funcionário com o cartão:

| Score de crédito | Evento que ele grava | O que significa |
|---|---|---|
| 7, 8 ou 9 | `LoanApproved` | Aprovado, ninguém precisa olhar |
| 5 ou 6 | `ManualApprovalRequired` | Encaminhado para análise manual: um analista decide |
| 1 a 4 | `LoanDenied` | Negado, ninguém precisa olhar |

Os scores são sorteados por igual de 1 a 9. No longo prazo, de cada 9 pedidos, 3 são aprovados, 2 vão para um analista e
4 são negados.

```mermaid
flowchart TB
  Checked["$et-CreditChecked<br/>todo evento CreditChecked"]
  DE{"Decision Engine<br/>score?"}
  Approved["LoanApproved"]
  Manual["ManualApprovalRequired"]
  Denied["LoanDenied"]
  Checked -->|"grupo decision-engine"| DE
  DE -->|"7 ou mais"| Approved
  DE -->|"5 ou 6"| Manual
  DE -->|"4 ou menos"| Denied
```

## A regra em código {#the-rule-in-code}

Este é o coração do [`DecisionEngineService.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.DecisionEngine/DecisionEngineService.cs). Os outros argumentos do evento estão
abreviados aqui:

```csharp
IEvent? decisionEvent = null;

if (@event.Score >= 7)
{
    decisionEvent = new LoanApproved(@event.Id, ...);
}
else if (@event.Score >= 5)
{
    decisionEvent = new ManualApprovalRequired(@event.Id, ...);
}
else
{
    decisionEvent = new LoanDenied(@event.Id, ...);
}
```

A ordem dos testes faz parte do trabalho. O segundo teste não diz "5 ou 6". Ele diz "5 ou mais", e só é alcançado quando
o score é menor que 7.

Os três eventos têm os mesmos campos: o id do pedido, um `DecisionType`, quem é o responsável, um motivo e a hora. O
Decision Engine sempre preenche `DecisionType.Automatic` e o nome `DECISION_ENGINE`. O motivo é uma frase curta com o
score dentro:

- `Score of 8 is high enough.`
- `Score of 6 requires manual approval.`
- `Score of 3 is too low.`

O motivo está ali para quem ler a pasta depois. Um evento que dissesse só "negado" deixaria essa pessoa adivinhando, e a
regra pode ter mudado até lá. O evento guarda a resposta dada naquele dia e o motivo dela.

::: details O que a regra não olha
**O valor.** Um pedido de 5.000 e um de 50.000 com o mesmo score recebem a mesma resposta. O evento do score nem contém o
valor. Para usá-lo, o Decision Engine teria que ler antes o stream do pedido.

**Scores fora de 1 a 9.** Nada verifica o intervalo. Um score 0 seria negado e um score 12, aprovado. O Credit Check não
produz nenhum dos dois, mas um birô de crédito de verdade usa outra escala, e aí esses dois números teriam que mudar.
[Chamar um birô de crédito de verdade](/pt-BR/beyond/real-credit-checks) trata disso.

**Os limites como configuração.** O 7 e o 5 estão escritos no código. Para mudá-los, você muda o código e reinicia o
programa. Os pedidos que já têm uma decisão ficam com ela, porque nada volta a passar pelos eventos antigos.
:::

## Em que ele difere do Credit Check {#how-it-differs-from-credit-check}

Os dois programas foram feitos no mesmo molde. O `Program.cs` só difere no nome do serviço e no namespace dele. Os dois
serviços passam um método ao `ConsumeAsync`, do projeto compartilhado. Ele cria o grupo se não houver nenhum, assina,
entrega um evento de cada vez e o confirma. A página do [Credit Check](/pt-BR/services/credit-check) percorre esses passos
com calma. Estas são as diferenças:

| | Credit Check | Decision Engine |
|---|---|---|
| Lê | `$et-LoanRequested` | `$et-CreditChecked` |
| Grupo de assinatura | `credit-check` | `decision-engine` |
| Método que passa ao `ConsumeAsync` | `CheckCreditScore` | `DecideOnCreditScore` |
| Grava | Sempre `CreditChecked` | Um de três eventos |
| Mesma entrada de novo | Um novo score aleatório | A mesma resposta |
| Escreve uma linha de log por resultado | Sim | Não, só em caso de erro |

A quinta linha merece um segundo olhar. É mais fácil conviver com um programa que dá a mesma resposta para a mesma
entrada. Se o Decision Engine tratar um score duas vezes, a segunda resposta não contradiz a primeira. O Credit Check não
tem essa sorte, porque sorteia um número novo a cada vez.

A última linha tem um lado prático. Quando você acompanha um pedido pelos [logs](/pt-BR/run/look-inside), o Credit Check
imprime `Credit checked for ... with score ...`, e o Decision Engine fica calado quando tudo dá certo. Olhe o stream do
pedido ou a aplicação web para ver o que ele decidiu.

## Acrescentando a decisão ao stream {#adding-the-decision-to-the-stream}

```csharp
await _kurrentDBClient.AppendToStreamAsync(
    $"loanRequest-{@event.Id:N}",
    StreamState.StreamRevision(resolvedEvent.Event.EventNumber),
    [decisionEvent.Serialize()],
    cancellationToken: cancellationToken);
```

Este é o fim do `DecideOnCreditScore`. Quando ele termina, o `ConsumeAsync` confirma o evento.

O score costuma ser o segundo evento do stream do pedido, então a revisão dele é 1. A gravação diz "acrescente isto só se
o último evento ainda for o número 1". Se algo mais foi acrescentado desde então, o KurrentDB recusa, e o pedido não tem
como terminar com duas decisões. [Versões e conflitos](/pt-BR/concepts/concurrency) explica a verificação.

O programa nunca olha o histórico do pedido. Ele confia em duas coisas: que o evento que recebeu é um score, e que o
KurrentDB vai recusar a gravação se a história tiver avançado. Isso o mantém pequeno. Também quer dizer que a regra só
pode usar o que está no evento do score.

Depois de encaminhar um pedido para análise manual, o Decision Engine terminou a parte dele. Ele não espera pelo analista
nem fica sabendo da resposta. O `LoanApproved` ou `LoanDenied` do analista vem da
[aplicação web](/pt-BR/services/underwriting/manual-decision), com `DecisionType.Manual` e o nome da própria pessoa.

## O que acontece nos casos extremos {#what-happens-at-the-edges}

**O evento não pode ser lido, ou a gravação falha.** O evento é estacionado, exatamente como no Credit Check. O log diz
`Failed to handle event 1 in 'loanRequest-…'; parking it.` com a exceção. O pedido fica em **Credit checked**, e a página o conta como em
andamento. [Eventos estacionados](/pt-BR/operations/parked-events) mostra como encontrá-lo e entregá-lo de novo.

**O mesmo score é entregue duas vezes.** Isso acontece quando o programa para entre a gravação e o ack. A segunda gravação
é recusada, porque o stream já tem a decisão. O worker escreve `Event 1 in 'loanRequest-…' was already handled.` no log,
confirma o evento e segue em frente. O pedido está bem, e ninguém precisa fazer nada.

**O grupo é novo e o stream não.** Como o Credit Check, o Decision Engine faz um grupo novo começar no primeiro evento do
seu stream, `$et-CreditChecked`. Os scores guardados antes de o programa rodar pela primeira vez também recebem a sua
decisão.

**A assinatura cai.** O programa registra um erro no log e assina de novo a cada dois segundos, até dar certo. Enquanto
isso, os scores se acumulam em `$et-CreditChecked`, e os pedidos param em **Credit checked**. O grupo mantém a posição
dele no KurrentDB, então o programa depois trata o que perdeu. Se o próprio KurrentDB foi reiniciado, alguns eventos podem
ser entregues duas vezes. [O que acontece quando uma parte falha](/pt-BR/operations/failures) explica quando.

**Dois eventos chegam juntos.** O segundo espera a pausa de dois segundos do primeiro. A pausa existe para o exemplo ser
fácil de acompanhar, como no Credit Check.

::: details Por que este é um programa separado
Duas comparações caberiam no Credit Check. O exemplo as mantém separadas para mostrar como
[serviços trabalham juntos por meio de eventos](/pt-BR/concepts/event-driven-services). Você pode parar o Decision Engine,
deixar alguns pedidos receberem score, iniciá-lo de novo e vê-lo pôr o trabalho em dia. Nenhum dos dois programas tem o
endereço do outro.

Há um preço. Dois programas precisam rodar, dois grupos precisam existir, e um pedido pode parar no meio do caminho. Para
uma regra tão pequena, uma equipe de verdade poderia muito bem escolher um programa só.
[O que acontece quando uma parte falha](/pt-BR/operations/failures) deixa você ver esse preço por conta própria.
:::

<div class="deeper">

**Para ir mais fundo:** [Regras de negócio](/pt-BR/concepts/business-rules) mostra onde uma regra como esta deve ficar e
como testá-la. [Decisões manuais](/pt-BR/services/underwriting/manual-decision) acompanha até o fim um pedido encaminhado
para análise manual.

</div>
