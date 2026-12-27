# Acompanhe um pedido

::: tip Em resumo
Mia Tanaka pede um empréstimo de $15,000. Esta página acompanha esse pedido do clique que o envia até a decisão, um
evento guardado de cada vez. Depois ela mostra os outros dois jeitos de a história terminar e o que acontece quando um
programa para no meio.
:::

## Veja o pedido andar {#watch-it-move}

A aplicação web tem uma página chamada **How it works** que desenha essa viagem ao vivo. Na gravação abaixo, o Automated
Applicants envia os seus quatro pedidos. Cada ponto é um evento de um pedido, indo do programa que o escreveu para o
KurrentDB e de lá para quem age em seguida.

![A página How it works: eventos viajam como pontos coloridos dos solicitantes para o KurrentDB, seguem para o Credit Check e o Decision Engine e terminam em Approved, Denied ou no analista de crédito, enquanto um log de eventos à direita explica cada passo](/images/how-it-works.gif)

## Do envio à decisão {#from-request-to-decision}

Mia é uma das pessoas fictícias que a aplicação web usa quando você clica em **Simulate application**. Veja o que um
clique desencadeia.

### O envio {#the-request}

1. **A aplicação web guarda o primeiro evento.** Ela dá ao pedido um id novo e acrescenta um evento `LoanRequested` com
   o nome, o endereço e o documento de Mia, além do valor. O evento é o primeiro de um stream novo, a lista que pertence
   só a esse pedido.
2. **A aplicação web responde na hora.** Ela diz "aceito", ou seja, "guardei o seu pedido". Ela não espera um score nem
   uma decisão.
3. **A página mostra uma linha nova.** A aplicação web também lê cada evento que o KurrentDB guarda. Ela vê o
   `LoanRequested` que ela mesma escreveu um instante antes, põe o pedido na lista e avisa todos os navegadores abertos.
   A linha diz **Submitted**.

### O score {#the-score}

4. **O KurrentDB entrega o evento ao Credit Check.** O Credit Check pediu para receber todo `LoanRequested`. Ele não
   sabe quem escreveu o evento, e isso não importa para ele.
5. **O Credit Check acrescenta o score.** Ele sorteia um número de 1 a 9. Digamos que saia 8. Ele acrescenta um evento
   `CreditChecked` ao stream de Mia, com a condição de que nada mais tenha entrado ali desde o envio.
6. **O Credit Check diz "pronto".** O KurrentDB risca esse pedido da lista do Credit Check. Enquanto isso, a aplicação
   web também leu `CreditChecked`, então a linha agora diz **Credit checked** e mostra o score.

### A decisão {#the-decision}

7. **O KurrentDB entrega o score ao Decision Engine.** O Decision Engine pediu para receber todo `CreditChecked`.
8. **O Decision Engine aplica a sua regra.** Um score de 7 ou mais é aprovado. Ele acrescenta um evento `LoanApproved`
   que diz que a decisão foi automática, que quem decidiu foi `DECISION_ENGINE` e por quê: "Score of 8 is high enough."
   (o score 8 é alto o bastante).
9. **A linha passa a dizer Approved.** Nenhum programa age sobre `LoanApproved`, então a história termina aqui.

O stream de Mia agora tem três eventos, numerados a partir do zero:

| Número | Evento | Escrito por |
|---|---|---|
| 0 | `LoanRequested` | Underwriting, a aplicação web |
| 1 | `CreditChecked`, score 8 | Credit Check |
| 2 | `LoanApproved`, automática | Decision Engine |

O número é o lugar do evento no stream, chamado de **revisão**. Você vê esses números na aplicação web quando abre um
pedido.

## A mesma história em sequência {#the-same-story-as-a-sequence}

Setas contínuas acrescentam um evento ao KurrentDB. Setas tracejadas são o KurrentDB repassando um evento.

```mermaid
sequenceDiagram
  actor B as Seu navegador
  participant U as Underwriting
  participant K as KurrentDB
  participant C as Credit Check
  participant D as Decision Engine

  B->>U: Simulate application
  U->>K: LoanRequested
  U-->>B: aceito
  K-->>U: LoanRequested
  U-->>B: Submitted
  K-->>C: LoanRequested
  C->>K: CreditChecked, 8
  K-->>U: CreditChecked
  U-->>B: Credit checked
  K-->>D: CreditChecked
  D->>K: LoanApproved
  K-->>U: LoanApproved
  U-->>B: Approved
```

O Credit Check e o Decision Engine não têm nenhuma seta entre si. Cada um só conhece o KurrentDB.

## Os três finais {#the-three-endings}

O score escolhe o final. Como os scores são sorteados e todos têm a mesma chance, você deve ver os três logo.

```mermaid
flowchart TB
  R["LoanRequested"] --> S["CreditChecked"]
  S -- "score 7 a 9" --> A["LoanApproved<br/>automática"]
  S -- "score 1 a 4" --> N["LoanDenied<br/>automática"]
  S -- "score 5 ou 6" --> M["ManualApprovalRequired"]
  M -- "o analista aprova" --> MA["LoanApproved<br/>manual"]
  M -- "o analista nega" --> MN["LoanDenied<br/>manual"]
```

**Aprovado pelo software.** Scores 7, 8 e 9. É a história de Mia, acima.

**Negado pelo software.** Scores de 1 a 4. Os passos são os mesmos, e o último evento é `LoanDenied`, com um motivo como
"Score of 3 is too low." (o score 3 é baixo demais).

**Encaminhado para análise manual.** Scores 5 e 6. O Decision Engine acrescenta `ManualApprovalRequired`, e a linha diz
**Needs review**. O software terminou a parte dele, e o pedido espera. Nada lembra ninguém e nenhum prazo vence, então
ele pode esperar para sempre.

Um analista de crédito abre o pedido, lê os eventos, digita o próprio nome e um motivo e clica em **Approve** ou
**Deny**. A aplicação web confere se o pedido ainda espera uma decisão e então acrescenta `LoanApproved` ou
`LoanDenied`, marcado como manual, com o nome e o motivo do analista. Esse stream termina com quatro eventos em vez de
três.

<div class="deeper">

**Para ir mais fundo:** [Decision Engine](/pt-BR/services/decision-engine) mostra as regras de score no código.
[Decisões manuais](/pt-BR/services/underwriting/manual-decision) acompanha o clique de um analista do formulário até o
evento guardado.

</div>

## Quando algo dá errado {#when-something-goes-wrong}

**O Credit Check está parado.** O pedido de Mia está guardado e a linha diz Submitted. Ela continua assim, porque ninguém
acrescenta um score. Quando o Credit Check volta, o KurrentDB entrega a ele o pedido que esperava, e a história segue.

**Dois analistas decidem no mesmo instante.** Os dois estão com o mesmo pedido aberto. Os dois clicam. Cada decisão é
acrescentada com a condição de que o stream não tenha mudado desde que foi lido. A primeira é guardada. A segunda é
recusada, e esse analista recebe o aviso de que o pedido mudou. O stream nunca tem duas decisões de duas pessoas.

**A aplicação web reinicia.** A lista dela só existe em memória, então o reinício a esvazia. A aplicação web lê de novo
todos os eventos guardados, desde o primeiro, e acaba com a mesma lista de antes.

<div class="deeper">

**Para ir mais fundo:** [Quebre você mesmo](/pt-BR/run/break-it) deixa você provocar os três casos.
[O que acontece quando uma parte falha](/pt-BR/operations/failures) passa por cada parte e diz o que se resolve sozinho.

</div>
