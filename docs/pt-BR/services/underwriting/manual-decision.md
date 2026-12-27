# Decisões manuais

::: tip Em resumo
Um pedido encaminhado para análise manual espera até um analista clicar em **Approve** ou **Deny**. O clique envia uma
requisição HTTP. A aplicação web a verifica, acrescenta `LoanApproved` ou `LoanDenied` ao stream do pedido e responde
`202`. Se outra pessoa decidiu antes, a resposta é `409` e nada é gravado. Esta página acompanha a requisição do clique
até o evento.
:::

## Dois analistas, uma pasta {#two-underwriters-one-folder}

Dois analistas de crédito, Priya e Tom, olham o quadro e veem o mesmo nome em "precisa de análise". Os dois levam uma cópia
da pasta para a mesa. Priya é mais rápida e acrescenta uma folha: "aprovado". Um minuto depois, Tom chega ao arquivo com
uma folha que diz "negado".

O arquivo tem uma regra. Quem acrescenta uma folha precisa dizer qual folha estava por cima quando olhou. Tom diz "folha
3". Mas agora a folha 4 está por cima, então o atendente manda Tom voltar e lê-la. A pasta nunca contém duas respostas.

No exemplo, os números das folhas são as revisões do stream, e o atendente é o KurrentDB.

## A requisição {#the-request}

```text
POST /api/applications/5f0c1d8e-7a34-4d0b-9c55-2f1e6a7b8c90/decision
Content-Type: application/json

{
  "decision": "Approve",
  "underwriter": "Priya Shah",
  "reason": "Stable income for ten years."
}
```

`decision` é `Approve` ou `Deny`. Os outros dois campos são texto livre. O corpo **não** diz qual versão do pedido o
analista estava olhando, um ponto que volta mais abaixo.

## Quatro verificações, nesta ordem {#four-checks-in-this-order}

```mermaid
flowchart TB
  Req["POST decision"]
  Loaded{"Lista carregada?"}
  Choice{"Há uma decisão?"}
  Rules{"ManualDecision.Decide"}
  Append{"Gravar na<br/>revisão esperada"}
  Ok["202 Accepted"]
  Err["503, 400, 404 ou 409<br/>nada é gravado"]
  Req --> Loaded
  Loaded -->|"sim"| Choice
  Choice -->|"sim"| Rules
  Rules -->|"aceito"| Append
  Append -->|"stream sem mudança"| Ok
  Loaded -->|"não"| Err
  Choice -->|"não"| Err
  Rules -->|"recusado"| Err
  Append -->|"o stream avançou"| Err
```

O endpoint em [`ApplicationEndpoints.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs) começa com as duas primeiras:

```csharp
if (await WaitForCatchUp(store, ct) is { } loading)
    return loading;

if (request.Decision is not { } outcome)
    return Results.BadRequest(new { error = "Choose Approve or Deny." });
```

A primeira linha espera [a lista](/pt-BR/services/underwriting/read-model) ficar completa, por até 10 segundos. Uma
resposta baseada em metade dos eventos poderia estar errada. A segunda garante que existe uma decisão.

A terceira verificação é uma função simples em [`ManualDecision.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ManualDecision.cs):

```csharp
if (application is null)
    return new ManualDecisionResult.NotFound();

if (application.Status != ApplicationStatus.PendingManualReview)
    return new ManualDecisionResult.Conflict(
        "This application is no longer waiting for manual review.");

if (string.IsNullOrWhiteSpace(underwriter) || string.IsNullOrWhiteSpace(reason))
    return new ManualDecisionResult.Invalid("Enter an underwriter name and a reason.");

// JSON may carry any number for an enum, so 7 gets this far.
if (!Enum.IsDefined(outcome))
    return new ManualDecisionResult.Invalid("Choose Approve or Deny.");
```

A ordem define qual mensagem você recebe quando várias coisas estão erradas. Num pedido já aprovado, um motivo em branco
não importa mais, então o analista fica sabendo da aprovação, e não do formulário.

Quando está tudo certo, a função monta o evento, sem os espaços em volta do nome e do motivo, e o devolve junto com a
revisão em que se baseou:

```csharp
return new ManualDecisionResult.Accepted(decision, application.StreamRevision);
```

`ManualDecision.Decide` não toca no banco de dados, no relógio nem na web. Ela recebe a hora como argumento e diz o que
deve acontecer. Isso a torna fácil de testar, e o repositório tem [seis testes](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/tests/LoanApplication.EventSourcing.Underwriting.WebApp.Tests/ManualDecisionTests.cs) para ela.
[Regras como funções simples](/pt-BR/concepts/business-rules) explica o estilo.

## De um resultado a uma resposta {#from-a-result-to-an-answer}

A função devolve um de quatro **tipos de resultado**, e o endpoint transforma cada um numa resposta HTTP:

| Resultado | Resposta | Texto |
|---|---|---|
| `NotFound` | `404` | Sem corpo |
| `Conflict` | `409` | `This application is no longer waiting for manual review.` |
| `Invalid` | `400` | `Enter an underwriter name and a reason.` ou `Choose Approve or Deny.` |
| `Accepted` | `202`, ou `409` se a gravação for recusada | O id do pedido, ou o erro mostrado abaixo |

Aqui, uma recusa não é uma exceção. Alguém ser mais rápido é um acontecimento comum num escritório, e quem chama precisa
lidar com isso de qualquer forma. Um tipo de resultado põe os quatro desfechos num só lugar, onde um `switch` passa por
eles.

## A gravação {#the-append}

```csharp
try
{
    await client.AppendToStreamAsync(
        $"loanRequest-{id:N}",
        StreamState.StreamRevision(accepted.ExpectedRevision),
        [accepted.Event.Serialize()],
        cancellationToken: ct);
}
catch (WrongExpectedVersionException)
{
    return Results.Conflict(new { error =
        "This application changed while you were deciding. Refresh and try again." });
}
return Results.Accepted(value: new { id });
```

`StreamRevision(...)` é a quarta verificação, e a única que não dá para enganar. O KurrentDB compara a revisão e grava o
evento num só passo. Se duas requisições chegam no mesmo instante, uma é gravada e a outra é recusada.

`202 Accepted` quer dizer "registrado, e a lista vai acompanhar". A resposta sai antes de a lista mudar, porque a lista só
muda quando o evento volta pela assinatura. Até lá, o navegador mostra "Decision recorded".
[Consistência eventual](/pt-BR/concepts/consistency) explica por que esse é o código de status honesto.

## Dois jeitos de receber um 409 {#two-ways-to-get-a-409}

Os dois conflitos querem dizer "alguém foi mais rápido". Eles são percebidos em momentos diferentes:

| | A lista já sabe | A lista ainda não sabe |
|---|---|---|
| Quando | A outra decisão entrou na lista antes desta requisição | A outra decisão está no KurrentDB, mas a lista ainda não a viu |
| Quem percebe | `ManualDecision.Decide` | O KurrentDB |
| Mensagem | `This application is no longer waiting for manual review.` | `This application changed while you were deciding. Refresh and try again.` |

Tom, que levou um minuto, recebe a primeira. Para receber a segunda, duas requisições precisam chegar tão perto uma da
outra que o primeiro evento ainda não tenha voltado à lista.

A primeira verificação bastaria quase sempre. A segunda é o que transforma "quase sempre" em "sempre". Seria um erro
deixá-la de fora por ela raramente disparar. [Versões e conflitos](/pt-BR/concepts/concurrency) percorre os tempos.

::: details O que a requisição não diz, e por que isso funciona aqui
A revisão vem da lista do servidor no momento da requisição, não da página que o analista estava olhando. Em muitos
sistemas, isso seria um bug. Alguém poderia aprovar a versão 5 de um documento olhando a versão 3.

Aqui, a verificação do status cobre isso. Enquanto um pedido espera análise, nada pode ser acrescentado a ele, a não ser a
decisão. Então, se ele ainda está esperando, ainda é o que o analista viu. Se um dia o exemplo permitisse outros eventos
nesse estado, como uma anotação ou um valor corrigido, a página teria que enviar a revisão que mostrou.
:::

## O que acontece nos casos extremos {#what-happens-at-the-edges}

**O pedido ainda não foi encaminhado.** Uma requisição para um pedido que ainda está em **Submitted** recebe o primeiro
`409`. As palavras "no longer waiting" (não está mais esperando) não são exatas nesse caso, já que ele ainda nem esperou. A
página nunca mostra o formulário nesse estado, então você só vê isso quando chama a API por conta própria.

**A resposta se perde.** O evento é gravado e a conexão cai antes de o `202` chegar. A página diz
`Could not reach the web app. Try again.` Uma segunda tentativa recebe um `409`, porque o pedido já está decidido. A
decisão conta uma vez.

**`decision` é outra coisa.** `"Maybe"` é recusado com `400` antes de o endpoint rodar. Um número é lido como a posição no
enum, então `0` quer dizer `Approve` e `1` quer dizer `Deny`. Um número sem nome, como `7`, passa pela segunda
verificação, porque existe uma decisão. A função o descobre com `Enum.IsDefined`, e a resposta é o mesmo `400`,
`Choose Approve or Deny.`

**Qualquer um pode decidir.** O nome do analista é o que foi digitado. O programa não verifica quem está pedindo, e o
evento registra o nome digitado como responsável. Num banco de verdade, essa é a primeira coisa a mudar.
[Segurança num sistema de verdade](/pt-BR/beyond/security) começa por aí.

**Ninguém decide.** O pedido espera para sempre. Nada no exemplo lembra alguém dele.
[Pedidos que ninguém decide](/pt-BR/beyond/deadlines) mostra maneiras de acrescentar isso.

<div class="deeper">

**Para ir mais fundo:** [API HTTP e hub](/pt-BR/reference/http-api) lista cada resposta com o corpo exato.
[Quebre você mesmo](/pt-BR/run/break-it) tem um exercício com dois analistas.

</div>
