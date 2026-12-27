# Acrescente um evento novo

::: tip Em resumo
Um exercício: quem analisa o pedido deve poder fazer uma pergunta ao solicitante antes de decidir. Isso precisa de um
evento novo, `MoreInformationRequested`, e de mudanças em oito arquivos que já existem. Você começa com um teste que falha
e termina com um botão novo na página. Nada disso está no repositório. É você quem digita.
:::

## Um tipo novo de folha {#a-new-kind-of-sheet}

Jane tem uma pasta com score 5. O motivo do empréstimo não está claro, então ela quer perguntar. Hoje o banco não tem uma
folha para isso. Ela só pode aprovar ou negar.

Então o banco imprime um formulário novo, "Mais informações solicitadas", com espaço para um nome e uma pergunta.
Imprimi-lo é a parte fácil. Todos que leem pastas também precisam conhecer o formulário novo. Quem cuida da lista na
parede precisa saber o que escrever ali, e Jane ainda precisa poder decidir depois.

## Decida antes de digitar {#decide-before-you-type}

- **O que aconteceu?** Um evento é um fato no passado: `MoreInformationRequested`.
- **O que ele leva?** O id do pedido, quem perguntou, a pergunta e a hora.
- **Quando é permitido?** Enquanto um pedido está com um analista, e uma segunda pergunta também pode.
- **O que ele muda?** O pedido ganha um status novo, `InformationRequested`. Ele ainda pode ser aprovado ou negado.

A resposta do solicitante fica de fora. Seria mais um evento, e um bom segundo exercício.

::: warning Um exercício, não uma funcionalidade
O código desta página foi escrito para esta página e não está no repositório. Trabalhe numa branch só sua.
:::

## Os arquivos {#the-files}

| Arquivo | Mudança |
|---|---|
| `Shared/Events/MoreInformationRequested.cs` | Novo: o evento |
| `Applications/LoanApplicationView.cs` | Um status novo |
| `Applications/LoanApplicationProjection.cs` | O que o evento faz com um pedido |
| `Applications/LoanApplicationStore.cs` | A que pedido o evento pertence |
| `Applications/ManualDecision.cs` | A regra |
| `Applications/ApplicationEndpoints.cs` | Um endpoint novo |
| `Pages/Index.cshtml` | Um botão |
| `wwwroot/js/applications.js` | O status, o botão, o formulário |
| `wwwroot/js/flow/flow-model.js` | A animação |

Todos, menos o primeiro, são da aplicação web, `src/LoanApplication.EventSourcing.Underwriting.WebApp`. Os workers não
mudam. Cada um lê só um tipo de evento, e o novo não é nenhum dos dois.

::: details Mais fundo: os workers só estão seguros por causa do momento
Os dois workers acrescentam com uma condição rígida: "só se nada veio depois do evento a que estou respondendo". Uma
pergunta só pode ser feita depois que o Decision Engine encaminhou o pedido para análise manual. Nessa hora os dois workers
já terminaram com ele, então o evento a mais não consegue atrapalhá-los.

Um evento que pode vir a **qualquer** momento, como uma observação do solicitante, seria diferente. Guardado entre
`LoanRequested` e `CreditChecked`, ele faria o KurrentDB recusar a gravação do Credit Check. O worker entende uma recusa
como "já foi tratado", confirma o evento e segue em frente. O pedido ficaria sem score, com apenas uma linha de informação
no log. [Versões e conflitos](/pt-BR/concepts/concurrency) mostra do que os workers precisariam então.
:::

## 1. O teste {#_1-the-test}

Ponha isto em `LoanApplicationStoreTests`. Ele conta a história inteira até a pergunta:

```csharp
[Fact]
public void Question_from_underwriter_moves_application_to_InformationRequested()
{
    var store = new LoanApplicationStore();
    var request = Request("11111111-0000-0000-0000-000000000001", "Alice", Start);
    store.Apply(request, 0);
    store.Apply(new CreditChecked(request.Id, 5, request.Customer.NationalId,
        Start.AddMinutes(1)), 1);
    store.Apply(new ManualApprovalRequired(request.Id, DecisionType.Automatic,
        "DECISION_ENGINE", "Review score", Start.AddMinutes(2)), 2);

    var view = store.Apply(new MoreInformationRequested(request.Id, "Jane",
        "What is the loan for?", Start.AddMinutes(3)), 3);

    Assert.Equal(ApplicationStatus.InformationRequested, view?.Status);
    Assert.Equal(3UL, view?.StreamRevision);
}
```

Ainda não compila, porque faltam dois nomes. Acrescente-os.

## 2. O evento e o status {#_2-the-event-and-the-status}

Um arquivo novo, `src/LoanApplication.EventSourcing.Shared/Events/MoreInformationRequested.cs`:

```csharp
namespace LoanApplication.EventSourcing.Shared.Events;

public record MoreInformationRequested(Guid Id, string Responsible, string Question,
    DateTimeOffset Timestamp) : IEvent;
```

E em `LoanApplicationView.cs`:

```csharp
public enum ApplicationStatus
{
    Submitted,
    CreditChecked,
    PendingManualReview,
    InformationRequested,
    Approved,
    Denied
}
```

Pôr o status novo no meio é seguro aqui. O status nunca é guardado, e o navegador o recebe como texto. Não faça o mesmo com
`DecisionType`, que é guardado como **número** dentro dos eventos.

Agora rode `dotnet test`. Tudo compila, e o teste novo deve falhar: `Apply` devolve `null`, porque o store não conhece o
evento. O compilador não avisou você disso. As duas expressões `switch` terminam em `_`, que significa "qualquer outra
coisa".

## 3. A lista {#_3-the-list}

Em `LoanApplicationStore.cs`, o store precisa encontrar o id. Acrescente uma linha acima de `_ => null`:

```csharp
MoreInformationRequested e => e.Id,
```

Em `LoanApplicationProjection.cs`, o evento precisa mudar o pedido. Acrescente isto acima de `_ => current`:

```csharp
(not null, MoreInformationRequested e) =>
    Append(current, nameof(MoreInformationRequested), revision, e.Timestamp,
        $"{e.Responsible} asked: {e.Question}")
        with { Status = ApplicationStatus.InformationRequested },
```

`Append` acrescenta a linha ao histórico e define a revisão nova. O teste deve passar agora.

::: details Mais fundo: e se você esquecer uma das duas linhas
Aí a aplicação web ignora o evento. Nenhum erro, nenhuma linha de log. Mas o stream no KurrentDB tem um evento a mais do
que a aplicação web pensa, então a próxima gravação dela espera uma revisão antiga, e o KurrentDB a recusa. Toda decisão
sobre esse pedido receberia um 409, de novo e de novo, também depois de um reinício.

É por isso que o teste passa pelo store e não só pela projeção. Ele cobre as duas linhas.
:::

## 4. A regra {#_4-the-rule}

Em `ManualDecision.cs`, a verificação do status agora é usada em dois lugares, então dê um nome a ela. Acrescente estes
dois métodos à classe:

```csharp
public static ManualDecisionResult AskForInformation(LoanApplicationView? application,
    string? underwriter, string? question, DateTimeOffset now)
{
    if (application is null)
        return new ManualDecisionResult.NotFound();

    if (!IsWithUnderwriter(application))
        return new ManualDecisionResult.Conflict(
            "This application is no longer waiting for manual review.");

    if (string.IsNullOrWhiteSpace(underwriter) || string.IsNullOrWhiteSpace(question))
        return new ManualDecisionResult.Invalid(
            "Enter an underwriter name and a question.");

    var asked = new MoreInformationRequested(application.Id,
        underwriter.Trim(), question.Trim(), now);
    return new ManualDecisionResult.Accepted(asked, application.StreamRevision);
}

private static bool IsWithUnderwriter(LoanApplicationView application) =>
    application.Status is ApplicationStatus.PendingManualReview
        or ApplicationStatus.InformationRequested;
```

Em `Decide`, troque a condição antiga:

```csharp
if (!IsWithUnderwriter(application))
    return new ManualDecisionResult.Conflict(
        "This application is no longer waiting for manual review.");
```

Se você esquecer isso, Jane pode perguntar, mas nunca decidir. Então escreva um teste para isso, em `ManualDecisionTests`,
e um para a pergunta:

```csharp
[Fact]
public void AskForInformation_builds_MoreInformationRequested()
{
    var result = ManualDecision.AskForInformation(Pending,
        "  Jane  ", "  What is the loan for?  ", Now);

    var accepted = Assert.IsType<ManualDecisionResult.Accepted>(result);
    Assert.Equal(
        new MoreInformationRequested(Pending.Id, "Jane", "What is the loan for?", Now),
        Assert.IsType<MoreInformationRequested>(accepted.Event));
    Assert.Equal(Pending.StreamRevision, accepted.ExpectedRevision);
}

[Fact]
public void Decide_after_a_question_is_accepted()
{
    var asked = Pending with { Status = ApplicationStatus.InformationRequested };

    var result = ManualDecision.Decide(asked, DecisionOutcome.Approve,
        "Jane", "Documents verified", Now);

    Assert.IsType<ManualDecisionResult.Accepted>(result);
}
```

## 5. O endpoint {#_5-the-endpoint}

Os dois endpoints fazem o mesmo com um resultado: transformá-lo num código de status e acrescentar o evento, se houver um.
Então mova o `switch` de `ApplicationEndpoints.cs` para um método próprio, ao lado de `WaitForCatchUp`:

```csharp
// Appends the event of an accepted result; every other result becomes an error status.
private static async Task<IResult> AppendIfAccepted(Guid id, ManualDecisionResult result,
    KurrentDBClient client, CancellationToken ct)
{
    switch (result)
    {
        case ManualDecisionResult.NotFound:
            return Results.NotFound();
        case ManualDecisionResult.Invalid invalid:
            return Results.BadRequest(new { error = invalid.Message });
        case ManualDecisionResult.Conflict conflict:
            return Results.Conflict(new { error = conflict.Message });
        case ManualDecisionResult.Accepted accepted:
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
                return Results.Conflict(new
                {
                    error = "This application changed while you were deciding. Refresh and try again."
                });
            }
            return Results.Accepted(value: new { id });
        default:
            throw new InvalidOperationException("Unknown manual decision result.");
    }
}
```

O endpoint de decisão fica mais curto, e o novo vem logo depois dele:

```csharp
api.MapPost("/{id:guid}/decision", async (Guid id, DecisionRequest request,
    LoanApplicationStore store, KurrentDBClient client, CancellationToken ct) =>
{
    if (await WaitForCatchUp(store, ct) is { } loading)
        return loading;

    if (request.Decision is not { } outcome)
        return Results.BadRequest(new { error = "Choose Approve or Deny." });

    var result = ManualDecision.Decide(store.Get(id), outcome,
        request.Underwriter, request.Reason, DateTimeOffset.UtcNow);
    return await AppendIfAccepted(id, result, client, ct);
});

api.MapPost("/{id:guid}/information-request", async (Guid id, InformationRequest request,
    LoanApplicationStore store, KurrentDBClient client, CancellationToken ct) =>
{
    if (await WaitForCatchUp(store, ct) is { } loading)
        return loading;

    var result = ManualDecision.AskForInformation(store.Get(id),
        request.Underwriter, request.Question, DateTimeOffset.UtcNow);
    return await AppendIfAccepted(id, result, client, ct);
});
```

O corpo da requisição nova precisa de um tipo. Ponha-o abaixo de `DecisionRequest`:

```csharp
public sealed record InformationRequest(string? Underwriter, string? Question);
```

A verificação de versão vem de graça. Se Jane pergunta enquanto um colega aprova, só um dos dois eventos é guardado.

## 6. A página {#_6-the-page}

Em `Pages/Index.cshtml`, mude o rótulo do campo de texto, porque agora ele tem dois usos, e acrescente um terceiro botão:

```html
<label class="field">
    <span>Reason or question</span>
    <textarea id="reason" name="reason" rows="3" required
              placeholder="Your reason, or what you want to ask"></textarea>
</label>
<div class="decision-actions">
    <button type="submit" class="btn btn-approve" name="decision" value="Approve">Approve</button>
    <button type="submit" class="btn btn-deny" name="decision" value="Deny">Deny</button>
    <button type="submit" class="btn" name="decision" value="Ask">Ask for information</button>
</div>
```

`wwwroot/js/applications.js` precisa de cinco mudanças. Primeiro, acrescente o status a `statuses`, depois de
`PendingManualReview`. A página procura ali cada status, e um que falta interrompe a lista inteira com um erro:

```js
InformationRequested: { label: 'Waiting for applicant', tone: 'review' },
```

Segundo, abaixo de `statuses`, acrescente a mesma pergunta que o servidor faz:

```js
const withUnderwriter = (a) =>
    a.status === 'PendingManualReview' || a.status === 'InformationRequested';
```

Terceiro, use-a no filtro `review`, para que o pedido não suma de todas as abas menos **All**:

```js
matches: withUnderwriter,
```

Quarto, em `renderDrawer`, mostre o texto certo e mantenha o formulário visível:

```js
const decision = view.decisionType
    ? `${view.decisionType} · ${view.decidedBy}`
    : view.status === 'InformationRequested' ? 'Waiting for the applicant'
    : view.status === 'PendingManualReview' ? 'Waiting for an underwriter' : 'Not decided yet';
```

```js
form.hidden = waiting || !withUnderwriter(view);
```

Quinto, o código que envia o formulário precisa escolher o endpoint. Troque a chamada a `fetch`:

```js
const asking = event.submitter?.value === 'Ask';
const underwriter = underwriterInput.value;
const text = reasonInput.value;
const action = asking ? 'information-request' : 'decision';
const response = await fetch(`/api/applications/${id}/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(asking
        ? { underwriter, question: text }
        : { decision: event.submitter?.value, underwriter, reason: text }),
});
```

Enquanto a página espera o evento, ela ainda diz "Decision sent…". Você pode melhorar esse texto, se quiser.

## 7. A animação {#_7-the-animation}

A [página How it works](/pt-BR/services/underwriting/flow-page) pergunta a `routeFor`, em `flow-model.js`, por onde um
evento passa. Para um tipo desconhecido, a função devolve `null`, e nada se move. Acrescente um caso acima de `default`:

```js
case 'MoreInformationRequested':
    return {
        hops: [['underwriter', 'store'], ['store', 'underwriter']],
        caption: 'The underwriter has a question. The web app appends '
            + 'MoreInformationRequested, and its own catch-up subscription brings it back.',
    };
```

Os dois trechos são linhas que o desenho já tem, então as visualizações 2D e 3D não precisam de mudança.

## 8. Experimente {#_8-try-it}

1. Rode `dotnet test`. Agora deve haver 20 testes, e todos devem passar.
2. [Inicie o exemplo](/pt-BR/run/aspire) e recarregue as abas do navegador que já estavam abertas. Uma página antiga não
   conhece o status novo.
3. Abra um pedido em **Needs review**, digite uma pergunta e clique em **Ask for information**. O selo deve mudar para
   **Waiting for applicant**, e a pergunta deve ser o evento `#3` do stream.
4. Aprove o mesmo pedido. Esse evento é o `#4`, um a mais do que de costume.
5. Reinicie a aplicação web. O pedido deve parecer igual, porque a lista é refeita a partir dos eventos.

Depois atualize [Eventos e streams](/pt-BR/reference/events) e [API HTTP e hub](/pt-BR/reference/http-api), nos dois
idiomas, e [rode as verificações](/pt-BR/contributing/checks) da documentação.

::: details Mais fundo: a mesma mudança num sistema em uso
Na sua máquina, você para tudo e inicia a versão nova. Com duas cópias da aplicação web num servidor, uma antiga e uma nova
rodam lado a lado por um momento. A antiga não encontra a classe do evento novo e o pula, com um erro no log. A partir daí
ela responde 409 a toda decisão sobre aquele pedido.

Então publique primeiro a parte que lê (os passos 1 a 3 e o status na página), e o botão depois.
[Mudar eventos](/pt-BR/beyond/changing-events) tem a regra geral.

Também não há um caminho fácil de volta. Depois que a primeira pergunta é guardada, o evento fica no log para sempre. Uma
versão antiga da aplicação web o pularia.
:::

<div class="deeper">

**Para ir mais fundo:** Escreva você mesmo o próximo evento: `InformationProvided`, a resposta do solicitante. Quem o
acrescenta? Que status vem depois dele? [Pedidos que ninguém decide](/pt-BR/beyond/deadlines) põe um prazo na espera.

</div>
