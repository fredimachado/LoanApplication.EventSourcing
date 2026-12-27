# APIs HTTP

::: tip Em resumo
O Underwriting é o único serviço do exemplo com uma API para outros programas. Ele tem quatro endpoints: listar os
pedidos, ler um, decidir um e simular um novo. Esta página mostra como eles são escritos com as minimal APIs do ASP.NET
Core e por que cada resposta tem o código de status que tem: 200, 202, 400, 404, 409 ou 503.
:::

## Um balcão com respostas padronizadas {#a-counter-with-standard-answers}

No balcão do banco, você entrega um formulário e recebe um papel de volta. O papel tem um carimbo, e existem poucos
carimbos: "Aqui está", "Recebido, em andamento", "Formulário mal preenchido", "Essa pasta não existe", "Tarde demais,
alguém foi mais rápido", "Volte mais tarde".

Você não precisa ler o texto do papel para saber o que fazer em seguida. O carimbo diz se é para ficar contente, corrigir o
formulário ou tentar de novo amanhã. E, como todos os balcões do país usam os mesmos carimbos, quem vem de fora também
entende.

Uma API HTTP funciona assim. Um programa envia uma **requisição** com um método e um endereço, como
`GET /api/applications`, e recebe uma **resposta** com um
[código de status](https://developer.mozilla.org/docs/Web/HTTP/Reference/Status). O código é o carimbo.

## Os quatro endpoints {#the-four-endpoints}

| Requisição | Faz | Sucesso |
|---|---|---|
| `GET /api/applications` | Lista todos os pedidos, o último alterado primeiro | 200 |
| `GET /api/applications/{id}` | Lê um, com o histórico | 200 |
| `POST /api/applications/{id}/decision` | Aprova ou nega um que precisa de análise | 202 |
| `POST /api/applications/simulate` | Acrescenta um pedido novo com dados inventados | 202 |

As duas requisições `GET` não mudam nada, então você pode repeti-las quantas vezes quiser. As duas `POST` tentam, cada uma,
acrescentar um evento.

Um **endpoint** é um endereço junto com o código que responde por ele. Com as
[minimal APIs](https://learn.microsoft.com/aspnet/core/fundamentals/minimal-apis), é uma chamada de método:

```csharp
var api = app.MapGroup("/api/applications");

api.MapGet("/", async (LoanApplicationStore store, CancellationToken ct) =>
    await WaitForCatchUp(store, ct) ?? Results.Ok(store.GetAll()));

api.MapGet("/{id:guid}", async (Guid id, LoanApplicationStore store, CancellationToken ct) =>
    await WaitForCatchUp(store, ct)
        ?? (store.Get(id) is { } application ? Results.Ok(application) : Results.NotFound()));
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs)

O ASP.NET Core olha os parâmetros e encontra cada valor: `id` no endereço, `store` entre os serviços registrados, `ct` na
conexão, para o trabalho parar quando quem chamou desliga. `WaitForCatchUp` devolve uma resposta 503 enquanto a lista ainda
está carregando e `null` nos outros casos, e `??` só usa o lado direito quando recebe `null`.

## Uma decisão e as suas respostas possíveis {#one-decision-and-its-possible-answers}

Esta requisição aprova um pedido:

```text
POST /api/applications/0f8fad5b-d9cb-469f-a165-70867728950e/decision
Content-Type: application/json

{ "decision": "Approve", "underwriter": "Jane", "reason": "Documents verified" }
```

Com a lista carregada, o endpoint verifica numa ordem fixa e para no primeiro "não":

```mermaid
flowchart TB
  A["POST decision"] --> C{"Escolheu Approve ou Deny?"}
  C -- "não" --> R2["400"]
  C -- "sim" --> D{"Pedido conhecido?"}
  D -- "não" --> R3["404"]
  D -- "sim" --> E{"Ainda precisa de análise?"}
  E -- "não" --> R4["409"]
  E -- "sim" --> F{"Nome, motivo e<br/>decisão válidos?"}
  F -- "não" --> R2
  F -- "sim" --> G{"O KurrentDB aceita<br/>a escrita?"}
  G -- "não, o stream já avançou" --> R4
  G -- "sim" --> R5["202"]
```

| Código | Significado | O que quem chamou deve fazer |
|---|---|---|
| 200 | Aqui está o que você pediu | Usar |
| 202 | Guardado, mas ainda não aparece na lista | Esperar a atualização |
| 400 | A requisição está errada | Corrigir, não repetir do jeito que está |
| 404 | Nenhum pedido com este id | Conferir o id |
| 409 | A requisição está certa, mas o pedido mudou | Carregar de novo e então decidir |
| 503 | O serviço não está pronto | Repetir um pouco mais tarde |

Dois deles merecem um olhar mais de perto.

**202 e não 200.** A decisão está guardada com segurança, mas a lista fica sabendo um instante depois. Um 200 daria a
entender que o próximo `GET` mostra o status novo, e pode ser que não mostre. Veja
[Consistência eventual](/pt-BR/concepts/consistency).

**409 e não 400.** Os dois dizem não, mas por motivos diferentes. Depois de um 400, a mesma requisição vai falhar para
sempre, porque há algo errado nela. Depois de um 409, não há nada errado na requisição. Ela chegou tarde demais. Veja
[Versões e conflitos](/pt-BR/concepts/concurrency).

::: details Códigos que vêm do framework
Algumas respostas são dadas antes que o código do exemplo rode:

- Um id que não é um GUID, como `/api/applications/17`, não combina com `{id:guid}`. Nenhum endpoint serve, então a resposta
  é 404.
- Um JSON quebrado, ou uma decisão como `"Maybe"`, não pode virar um `DecisionRequest`. O ASP.NET Core responde 400.
- Se o KurrentDB não puder ser alcançado durante uma escrita, ninguém captura a exceção, e a resposta é um 500.

Um número é um caso especial. A configuração JSON dos enums aceita `"decision": 7`, embora nenhum resultado tenha esse
número. Ele então passa pelo ASP.NET Core e chega a `ManualDecision.Decide`, que o confere depois do nome e do motivo. A
resposta é o 400 do próprio exemplo, "Choose Approve or Deny."

As respostas do framework não trazem o texto em `error` que as do próprio exemplo trazem. A página está pronta para isso: ela mostra
"This application was not found." para um 404 e "The server answered ..." com o número para o resto.
:::

## O formato de um erro {#the-shape-of-an-error}

As respostas 400, 409 e 503 do próprio exemplo têm todas o mesmo corpo pequeno:

```json
{ "error": "Enter an underwriter name and a reason." }
```

O texto é escrito para pessoas, e a página o mostra como está. Programas devem olhar o código de status. Um 404 não tem
corpo, porque não há nada a acrescentar.

::: details O jeito padronizado: problem details
Existe um padrão para corpos de erro, a [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457), chamado problem details. Ele
define campos como `title`, `status` e `detail`, e o ASP.NET Core pode criá-los com `Results.Problem`.

Para uma API com uma única página web como usuária, um campo `error` basta. Quando outras equipes chamam uma API, a forma
padronizada vale a pena, porque as ferramentas delas já sabem lê-la.
:::

## O endpoint continua fino {#the-endpoint-stays-thin}

O código do endpoint de decisão faz três trabalhos: transforma a requisição em valores, chama
[`ManualDecision.Decide`](/pt-BR/concepts/business-rules) e transforma o resultado num código de status. Ele não tem nenhuma
regra sobre empréstimos.

```csharp
case ManualDecisionResult.NotFound:
    return Results.NotFound();
case ManualDecisionResult.Invalid invalid:
    return Results.BadRequest(new { error = invalid.Message });
case ManualDecisionResult.Conflict conflict:
    return Results.Conflict(new { error = conflict.Message });
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs)

Isso mantém duas linguagens separadas. "Conflito" significa algo na mesa de análise. "409" significa algo em HTTP. O
endpoint traduz.

::: details A resposta se perdeu: minha decisão foi guardada?
Jane aperta Approve, o evento é guardado, e então a rede falha antes de o 202 chegar até ela. A página diz "Could not reach
the web app. Try again." Ela tenta e recebe um 409.

Esse 409 está certo: o pedido foi decidido, por ela. Ela vê o próprio nome no painel de detalhes. Nada foi guardado duas
vezes, porque a [revisão esperada](/pt-BR/concepts/concurrency) barra a segunda. Um programa que chama esta API deve fazer o
mesmo que Jane: depois de um 409, ler o pedido e ver quem decidiu.

"Simulate application" não tem essa proteção. Cada chamada cria um id novo, então uma chamada repetida acrescenta um segundo
pedido. Para dados inventados, tudo bem. Um endpoint real de "pedir um empréstimo" deixaria quem chama enviar o id, para que
`NoStream` pudesse recusar a repetição.
:::

::: details O que uma API pública acrescentaria
O exemplo se limita ao que a página precisa. Uma API para outros também precisaria de:

- **Login.** Quem conseguir acessar a aplicação web pode decidir e pode digitar qualquer nome. Veja
  [Segurança num sistema de verdade](/pt-BR/beyond/security).
- **Páginas.** `GET /api/applications` devolve todos os pedidos já feitos numa resposta só.
- **Uma descrição** que ferramentas consigam ler, como [OpenAPI](https://www.openapis.org/).
- **Menos dados.** Cada pedido na lista inclui o documento de identidade do solicitante e o histórico inteiro, precise
  quem chamou deles ou não.
:::

<div class="deeper">

**Para ir mais fundo:** [API HTTP e hub](/pt-BR/reference/http-api) lista cada requisição e resposta por completo.

</div>

## Saiba mais {#learn-more}

- Microsoft, [Minimal APIs no ASP.NET Core](https://learn.microsoft.com/aspnet/core/fundamentals/minimal-apis)
- MDN, [409 Conflict](https://developer.mozilla.org/docs/Web/HTTP/Reference/Status/409)
- MDN, [503 Service Unavailable](https://developer.mozilla.org/docs/Web/HTTP/Reference/Status/503)
