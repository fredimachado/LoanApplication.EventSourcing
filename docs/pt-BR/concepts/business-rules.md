# Regras como funções simples

::: tip Em resumo
Os dois lugares do Underwriting que guardam regras, "esta decisão pode ser tomada?" e "como está o pedido agora?", são
funções simples. Entram valores, sai um valor, e nada mais acontece. Esta página mostra por que isso as torna fáceis de
ler e de testar, para que servem os tipos de resultado e onde o mundo de fora entra.
:::

## Um cartão de regras no balcão {#a-rule-card-on-the-counter}

Na mesa de análise há um cartão impresso: "Decida só pedidos que esperam por uma pessoa. Uma decisão precisa de um nome e
de um motivo." Qualquer um pode pegar o cartão, olhar uma pasta e dizer sim ou não. Para isso não é preciso computador,
arquivo nem telefone. Você também pode treinar com pastas inventadas, e nada muda no arquivo de verdade.

Levar a folha ao arquivo é outro trabalho. Ele pode dar errado de maneiras que o cartão desconhece: o arquivo está
fechado, ou outra pessoa foi mais rápida.

Um bom código mantém o cartão e o transporte separados.

## A regra de uma decisão manual {#the-rule-for-a-manual-decision}

Este é o cartão em C#:

```csharp
public static ManualDecisionResult Decide(LoanApplicationView? application, DecisionOutcome outcome,
    string? underwriter, string? reason, DateTimeOffset now)
{
    if (application is null)
        return new ManualDecisionResult.NotFound();

    if (application.Status != ApplicationStatus.PendingManualReview)
        return new ManualDecisionResult.Conflict("This application is no longer waiting for manual review.");

    if (string.IsNullOrWhiteSpace(underwriter) || string.IsNullOrWhiteSpace(reason))
        return new ManualDecisionResult.Invalid("Enter an underwriter name and a reason.");

    // JSON may carry any number for an enum, so 7 gets this far.
    if (!Enum.IsDefined(outcome))
        return new ManualDecisionResult.Invalid("Choose Approve or Deny.");

    // ... build LoanApproved or LoanDenied
    return new ManualDecisionResult.Accepted(decision, application.StreamRevision);
}
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ManualDecision.cs)

Veja o que falta. Não há `await`, nem cliente de banco de dados, nem logger, nem HTTP. Tudo de que ela precisa entra pelos
parâmetros, e tudo o que ela tem a dizer sai pelo valor de retorno. Ela não guarda o evento. Ela devolve o evento que deve
ser guardado.

Uma função assim se chama **função pura**: a mesma entrada sempre dá a mesma saída, e chamá-la não muda mais nada.

## Duas metades: decidir e fazer {#two-halves-decide-and-do}

```mermaid
flowchart TB
  A["Endpoint: lê o pedido<br/>da lista"] --> B["ManualDecision.Decide<br/>função pura"]
  B -- "Accepted, com o evento" --> C["Endpoint: acrescenta<br/>no KurrentDB"]
  B -- "NotFound, Conflict<br/>ou Invalid" --> D["Endpoint: responde<br/>404, 409 ou 400"]
  C -- "guardado" --> E["202"]
  C -- "recusado" --> F["409"]
```

O endpoint faz tudo o que toca o mundo de fora: busca o pedido, lê o relógio, chama a regra, acrescenta o evento e escolhe
o código de status. A regra fica no meio e não toca em nada. Esse arranjo costuma ser chamado de "núcleo funcional" com uma
"casca imperativa" em volta (functional core, imperative shell).

## A resposta é um valor {#the-answer-is-a-value}

`Decide` pode terminar de quatro jeitos, e cada um é um tipo próprio:

```csharp
public abstract record ManualDecisionResult
{
    public sealed record Accepted(IEvent Event, ulong ExpectedRevision) : ManualDecisionResult;
    public sealed record NotFound : ManualDecisionResult;
    public sealed record Conflict(string Message) : ManualDecisionResult;
    public sealed record Invalid(string Message) : ManualDecisionResult;
}
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ManualDecision.cs)

O tipo de retorno, na primeira linha do método, já diz que ele pode responder não. Cada resposta leva só o que precisa:
`Accepted` tem o evento e a [revisão](/pt-BR/concepts/concurrency) em que a decisão se baseou, `Conflict` tem uma mensagem,
`NotFound` não tem nada. Só uma decisão aceita tem um evento, então quem chama não consegue acrescentar um por engano
depois de um "não".

O endpoint transforma cada tipo numa resposta HTTP com um `switch`. A regra em si não sabe nada de códigos de status.
[APIs HTTP](/pt-BR/concepts/http-apis) mostra essa metade.

::: details Por que não lançar uma exceção?
Um analista que esquece o motivo é um acontecimento normal do dia. Uma exceção diz "algo está quebrado aqui" e pula todo o
código entre o `throw` e o `catch`. De fora não se vê que um método lança exceção, então quem chama se esquece de tratar.

A regra prática neste código: uma resposta que o usuário pode causar é um valor, e um erro no programa é uma exceção.
`Decide` tem as duas.

A configuração JSON dos enums aceita números além de nomes, então uma requisição pode trazer `"decision": 7`. Isso é um
engano do usuário, e `Enum.IsDefined` o transforma no valor `Invalid`. Mais abaixo, o `switch` que monta o evento só
conhece Approve e Deny e lança uma `ArgumentOutOfRangeException` para o resto. Hoje nada chega a essa linha. Ela dispararia
se alguém acrescentasse um terceiro resultado ao enum e esquecesse o evento dele.
:::

## A hora vem de fora {#the-time-comes-in-from-outside}

`Decide` tem um parâmetro `now`, e é fácil não perceber por quê. Se a função lesse `DateTimeOffset.UtcNow` por conta
própria, daria outro resultado a cada chamada, e um teste só conseguiria conferir que a hora está "mais ou menos certa".

O endpoint passa a hora real. Um teste passa a hora que quiser:

```csharp
private static readonly DateTimeOffset Now = new(2026, 12, 2, 9, 3, 0, TimeSpan.Zero);
```

O mesmo vale para a [projeção](/pt-BR/concepts/read-models), que tira do evento a hora de cada linha do histórico. Montada
hoje ou no ano que vem, a visão diz a mesma coisa.

## Testes sem nada em volta {#tests-without-anything-around-them}

Como a regra não precisa de nada, um teste também não precisa:

```csharp
[Fact]
public void Decide_blank_underwriter_is_invalid()
{
    var result = ManualDecision.Decide(Pending, DecisionOutcome.Approve, "  ", "Documents verified", Now);

    Assert.IsType<ManualDecisionResult.Invalid>(result);
}
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/tests/LoanApplication.EventSourcing.Underwriting.WebApp.Tests/ManualDecisionTests.cs)

`Pending` é um objeto comum na classe de teste: um pedido com score 5 que espera por análise. Nenhum KurrentDB roda, nenhum
servidor web inicia, e nada precisa ser simulado. Os cinco testes de `ManualDecision` cobrem as duas decisões e os três
jeitos de dizer não.

A projeção é testada do mesmo jeito. Entregue uma visão e um evento, e compare a visão que volta.

::: details O que estes testes não contam
Eles mostram que a regra está certa. Não mostram que o endpoint a chama, que o evento pode ser guardado e lido de volta, ou
que o KurrentDB recusa a segunda decisão. Nada no repositório testa essas partes hoje. Elas precisam de um teste com um
KurrentDB de verdade, mais lento de rodar, então você escreveria menos deles.
[Rode as verificações](/pt-BR/contributing/checks) lista o que está coberto e o que não está.
:::

## Onde o exemplo não faz isso {#where-the-sample-doesn-t-do-this}

A regra mais importante do exemplo, qual score leva a qual resposta, não é uma função própria. Ela fica dentro do método do
Decision Engine que também escreve, confirma e espera:

```csharp
if (@event.Score >= 7)
{
    decisionEvent = new LoanApproved(@event.Id, DecisionType.Automatic, "DECISION_ENGINE", $"Score of {@event.Score} is high enough.", DateTimeOffset.UtcNow);
}
else if (@event.Score >= 5)
{
    // ... ManualApprovalRequired
}
else
{
    // ... LoanDenied
}
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.DecisionEngine/DecisionEngineService.cs)

Ela é curta e fácil de ler. Só que um teste para "5 precisa de uma pessoa, 7 é aprovado" exigiria uma assinatura e um
cliente do KurrentDB, então esse teste não existe. Uma função que recebe o evento `CreditChecked` e a hora, e devolve o
evento da decisão, seria parecida com `ManualDecision.Decide` e poderia ser testada em poucas linhas.

Os mesmos números também aparecem na aplicação web, nas cores e nos textos das duas páginas. Se você os mudar no Decision
Engine, mude-os lá também. [Decision Engine](/pt-BR/services/decision-engine) percorre as regras.

::: details Quando funções puras não bastam
Algumas regras precisam perguntar a alguém, como "esta pessoa já é cliente?". Então divida o trabalho em três: busque a
resposta primeiro, passe-a para a função pura e aja conforme o resultado. Isso funciona enquanto você sabe de antemão o que
buscar.

Se uma regra precisa decidir no meio do caminho o que perguntar em seguida, você pode ter vários passos puros com chamadas
entre eles. As partes que decidem continuam pequenas e testáveis, e as partes que chamam continuam simples.
:::

<div class="deeper">

**Para ir mais fundo:** [Decisões manuais](/pt-BR/services/underwriting/manual-decision) acompanha uma decisão pelas duas
metades.

</div>

## Saiba mais {#learn-more}

- Microsoft, [Records em C#](https://learn.microsoft.com/dotnet/csharp/fundamentals/types/records)
- Microsoft, [Boas práticas para testes unitários no .NET](https://learn.microsoft.com/dotnet/core/testing/unit-testing-best-practices)
