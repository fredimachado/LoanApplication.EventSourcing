# API HTTP e hub

::: tip Em resumo
A aplicação web tem quatro endpoints de API em `/api/applications`, um hub SignalR, duas páginas e dois endereços de saúde.
Esta página lista cada um com a requisição, todas as respostas e o texto exato dos erros.
[APIs HTTP](/pt-BR/concepts/http-apis) explica por que os códigos de status são esses.
:::

## Endereços {#addresses}

Com o [Aspire](/pt-BR/run/aspire), a aplicação web responde em `https://localhost:7061` e `http://localhost:5285`. O segundo
redireciona para o primeiro, com o status `307`. [Portas e URLs](/pt-BR/reference/ports) tem os outros jeitos de rodá-la. As
tabelas abaixo deixam o endereço de fora.

Para chamar a API com o [curl](https://curl.se/), você pode usar direto o endereço HTTPS:

```sh
curl https://localhost:7061/api/applications
```

Se o curl não confia no certificado de desenvolvimento, acrescente `-k`. Isso desliga a verificação do certificado, o que é
aceitável na sua própria máquina e em nenhum outro lugar.

Nenhum endpoint pergunta quem você é. [Segurança num sistema de verdade](/pt-BR/beyond/security) trata do que falta.

## Endpoints {#endpoints}

| Endpoint | O que faz | Respostas |
|---|---|---|
| `GET /api/applications` | Todos os pedidos | 200, 503 |
| `GET /api/applications/{id}` | Um pedido | 200, 404, 503 |
| `POST /api/applications/{id}/decision` | A decisão de um analista | 202, 400, 404, 409, 415, 503 |
| `POST /api/applications/simulate` | Envia um pedido inventado | 202 |

Os nomes das propriedades são camelCase, ou seja, começam com letra minúscula. Os enums são escritos pelo nome. Os erros que
a própria API informa têm um único formato:

```json
{ "error": "Read model is still loading" }
```

Qualquer endpoint também pode responder `500`. Nos dois que gravam, isso acontece quando o KurrentDB está inacessível.
[Erros sem o formato de erro](#errors-without-the-error-form) tem os detalhes.

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs)

## `GET /api/applications` {#get-api-applications}

Devolve todos os pedidos, primeiro os alterados mais recentemente. Não há paginação nem filtro.

**200** com um array de pedidos:

```json
[
  {
    "id": "5f0c1d8e-7a34-4d0b-9c55-2f1e6a7b8c90",
    "applicantName": "Alice Spencer",
    "nationalId": "1234567890",
    "city": "Some City",
    "state": "Queensland",
    "loanAmount": 10000,
    "creditScore": 6,
    "status": "PendingManualReview",
    "decisionType": null,
    "decidedBy": null,
    "reason": "Score of 6 requires manual approval.",
    "submittedAt": "2026-12-27T05:48:09.1265029+00:00",
    "lastUpdatedAt": "2026-12-27T05:48:09.6035518+00:00",
    "streamRevision": 2,
    "history": [
      {
        "type": "LoanRequested",
        "revision": 0,
        "timestamp": "2026-12-27T05:48:09.1265029+00:00",
        "summary": "Alice Spencer requested $10,000"
      },
      {
        "type": "CreditChecked",
        "revision": 1,
        "timestamp": "2026-12-27T05:48:09.4410217+00:00",
        "summary": "Credit score 6"
      },
      {
        "type": "ManualApprovalRequired",
        "revision": 2,
        "timestamp": "2026-12-27T05:48:09.6035518+00:00",
        "summary": "Manual review required: Score of 6 requires manual approval."
      }
    ]
  }
]
```

Se não houver pedidos, o array vem vazio.

**503** com `Read model is still loading`, quando a aplicação web não terminou de ler o histórico em até 10 segundos depois da
requisição.

### Campos de um pedido {#fields-of-an-application}

| Campo | Tipo | Conteúdo |
|---|---|---|
| `id` | GUID | O id do pedido |
| `applicantName`, `nationalId`, `city`, `state` | texto | Vêm de `LoanRequested`. A rua não está incluída. |
| `loanAmount` | número | O valor pedido |
| `creditScore` | número ou `null` | `null` até o score ser conhecido |
| `status` | texto | Veja a próxima tabela |
| `decisionType` | `"Automatic"`, `"Manual"` ou `null` | Como foi decidido. `null` até lá, também enquanto espera a análise manual. |
| `decidedBy` | texto ou `null` | `DECISION_ENGINE` ou o nome do analista |
| `reason` | texto ou `null` | O motivo do último encaminhamento ou da decisão |
| `submittedAt`, `lastUpdatedAt` | data e hora | As horas do primeiro e do último evento |
| `streamRevision` | número | A revisão do último evento |
| `history` | array | Uma entrada por evento, a mais antiga primeiro |

| `status` | Depois de qual evento | Aparece na página como |
|---|---|---|
| `Submitted` | `LoanRequested` | Submitted |
| `CreditChecked` | `CreditChecked` | Credit checked |
| `PendingManualReview` | `ManualApprovalRequired` | Needs review |
| `Approved` | `LoanApproved` | Approved |
| `Denied` | `LoanDenied` | Denied |

## `GET /api/applications/{id}` {#get-api-applications-id}

Devolve um pedido. `{id}` é o GUID, com ou sem hifens.

| Resposta | Quando | Corpo |
|---|---|---|
| 200 | O pedido existe | Um pedido, no formato acima |
| 404 | Nenhum pedido tem esse id, ou `{id}` não é um GUID | Vazio |
| 503 | O histórico ainda não foi lido, depois de 10 segundos | `Read model is still loading` |

Um pedido enviado há um instante também pode dar `404`, até o evento dele chegar à lista da aplicação web.

## `POST /api/applications/{id}/decision` {#post-api-applications-id-decision}

Registra a decisão de um analista sobre um pedido que está esperando por uma.

```json
{
  "decision": "Approve",
  "underwriter": "Priya Shah",
  "reason": "Stable income for ten years."
}
```

| Campo | Obrigatório | Conteúdo |
|---|---|---|
| `decision` | Sim | `"Approve"` ou `"Deny"`, em maiúsculas ou minúsculas. Os números `0` e `1` querem dizer o mesmo. |
| `underwriter` | Sim | Qualquer texto que não seja só espaços. Os espaços em volta são removidos. |
| `reason` | Sim | O mesmo |

As verificações rodam na ordem desta tabela, e a primeira que falha dá a resposta:

| Resposta | Quando | Corpo |
|---|---|---|
| 415 | A requisição não é enviada como `application/json` | Sem o formato de erro |
| 400 | Sem corpo, JSON quebrado, ou um `decision` que não é uma palavra conhecida | Sem o formato de erro |
| 503 | O histórico ainda não foi lido, depois de 10 segundos | `Read model is still loading` |
| 400 | `decision` falta ou é `null` | `Choose Approve or Deny.` |
| 404 | Nenhum pedido tem esse id | Vazio |
| 409 | O status não é `PendingManualReview` | `This application is no longer waiting for manual review.` |
| 400 | `underwriter` ou `reason` falta ou está em branco | `Enter an underwriter name and a reason.` |
| 400 | `decision` é um número que não quer dizer nada, como `7` | `Choose Approve or Deny.` |
| 409 | O stream avançou desde que a lista foi atualizada | `This application changed while you were deciding. Refresh and try again.` |
| 202 | O evento está guardado | O id do pedido |

O corpo do `202`:

```json
{ "id": "5f0c1d8e-7a34-4d0b-9c55-2f1e6a7b8c90" }
```

`202` quer dizer que o evento está no KurrentDB. A lista acompanha um instante depois, então um `GET` logo em seguida ainda
pode mostrar o status antigo. [Decisões manuais](/pt-BR/services/underwriting/manual-decision) acompanha a requisição pelo
código.

::: details Mais fundo: um número que não é uma decisão
`"decision": 7` passa pela verificação do JSON, porque o .NET aceita qualquer número para um enum. Por isso, a regra das
decisões manuais olha de novo, depois das suas outras verificações. É por isso que `7` para um pedido que não existe dá
`404`, e não `400`.
:::

## `POST /api/applications/simulate` {#post-api-applications-simulate}

Envia um pedido em nome de uma entre oito pessoas inventadas. A requisição não tem corpo. O valor é aleatório, de 5.000 a
50.000, em passos de 500.

**202** com o id do pedido novo:

```json
{ "id": "8a4b0e52-3c1f-4a86-b0d7-64e1f2a95d13" }
```

Ele não espera o histórico ser lido, então funciona enquanto os outros ainda respondem `503`.

## Erros sem o formato de erro {#errors-without-the-error-form}

Alguns erros vêm do ASP.NET Core, antes ou fora do código da própria API. Eles não têm o campo `error`:

| Erro | Em Development | Nos outros ambientes |
|---|---|---|
| 400 para um corpo que não pode ser lido | A página de erro do ASP.NET Core, com detalhes | Vazio |
| 415 para outro tipo de conteúdo | A página de erro do ASP.NET Core, com detalhes | Vazio |
| 500 para uma exceção | A página de erro do ASP.NET Core, com detalhes | A página `/Error` em HTML, com um id da requisição |

A página Applications lida com os dois tipos. Se uma resposta não tem o texto `error`, ela mostra `The server answered 500.`
com o número que recebeu, ou `This application was not found.` para um `404`.

## O hub {#the-hub}

| | |
|---|---|
| Endereço | `/underwritingHub` |
| Tecnologia | [SignalR](https://learn.microsoft.com/aspnet/core/signalr/introduction), com o formato JSON dele |
| Métodos que um navegador pode chamar | Nenhum |
| Mensagens que ele envia | `ApplicationChanged` |
| Quem as recebe | Todos os navegadores conectados |

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/UnderwritingHub.cs)

### ApplicationChanged {#applicationchanged}

Enviada uma vez para cada evento que muda um pedido, depois que a aplicação web leu o histórico. A mensagem tem um argumento:

```json
{
  "application": {
    "id": "5f0c1d8e-7a34-4d0b-9c55-2f1e6a7b8c90",
    "status": "CreditChecked",
    "streamRevision": 1
  },
  "event": {
    "type": "CreditChecked",
    "revision": 1,
    "timestamp": "2026-12-27T05:48:09.4410217+00:00",
    "summary": "Credit score 6"
  }
}
```

`application` está abreviado aqui. Ele tem todos os campos de um pedido na API, inclusive o histórico. `event` é a entrada
mais nova desse histórico.

As mensagens não são guardadas. Um navegador que não estava conectado não as recebe depois e precisa buscar a lista de novo.
[Atualizações ao vivo](/pt-BR/concepts/real-time) explica isso.

## Páginas {#pages}

| Endereço | Página |
|---|---|
| `/` | **Applications**, também em `/Index` |
| `/Flow` | **How it works** |
| `/Error` | A página de erro fora do ambiente Development |

## Saúde {#health}

| Endereço | Respostas | Onde |
|---|---|---|
| `GET /health` | 200 com o texto `Healthy`, ou 503 com `Unhealthy` quando o KurrentDB não pode ser lido | Aplicação web, Credit Check, Decision Engine |
| `GET /alive` | 200 com `Healthy` enquanto o programa roda | Os mesmos três, só em Development |

O Automated Applicants não tem servidor web nem endereço de saúde.
[AppHost e service defaults](/pt-BR/services/apphost) diz o que essas respostas significam e o que deixam de fora.
