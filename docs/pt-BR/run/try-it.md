# Experimente

::: tip Em resumo
Este é um passeio guiado para quando o exemplo estiver rodando. Você olha os pedidos que já estão lá, envia um, lê os
eventos dele e decide outro você mesmo, no papel de analista de crédito. Depois vê tudo se mexer na página How it works e
faz o mesmo por um terminal.
:::

## Antes de começar {#before-you-start}

Suba o exemplo como [Rode com o Aspire](/pt-BR/run/aspire) mostra. Depois abra a aplicação web pela linha
`underwriting-webapp` do painel do Aspire, ou vá para `https://localhost:7061`.

A página se chama **Applications**. No canto superior direito, um pequeno rótulo diz **Live** quando a página está
conectada à aplicação web. Enquanto ele disser isso, você nunca precisa recarregar.

Agora você está atrás do balcão do banco. Cada linha é uma pasta.

## 1. Veja os quatro primeiros pedidos {#_1-look-at-the-first-four-applications}

O Automated Applicants enviou quatro pedidos quando o exemplo subiu: Alice Spencer, Bob Johnson, Charlie Brown e Diana
Prince, pedindo $10,000, $15,000, $20,000 e $25,000. Quando você olhar, a maioria já terá um resultado.

- Os quatro quadros no topo fazem a conta: **Total**, **Needs review**, **Approved** e **Denied**. Approved e Denied
  também dizem quantos foram decididos pelo software ("Automatic") e quantos por uma pessoa ("Manual").
- Os botões abaixo dos quadros filtram a lista. **In progress** mostra os pedidos que ainda não têm decisão nem foram
  encaminhados para análise manual.
- O pedido que mudou por último é sempre o primeiro.

Se Alice Spencer ficar em **Submitted**, você encontrou uma condição de corrida que pode acontecer na primeiríssima vez.
[Rode com o Aspire](/pt-BR/run/aspire#what-starts-and-in-what-order) explica. Os próximos passos funcionam do mesmo
jeito.

## 2. Envie um pedido {#_2-submit-an-application}

1. Clique em **Simulate application**. A aplicação web inventa um pedido para uma de oito pessoas fictícias, com um valor
   entre $5,000 e $50,000.
2. Observe a linha nova. Ela diz **Submitted**, depois **Credit checked** com um score e depois **Approved**, **Denied**
   ou **Needs review**. Quando não há mais nada na fila, os passos vêm tão rápido que talvez você só veja o último.
3. Clique no botão cinco ou seis vezes seguidas. Agora dá para ver os passos. Cada worker trata um pedido de cada vez e
   descansa dois segundos depois de cada um, então os pedidos formam uma fila. Abra **In progress** para ver a fila
   diminuir.

O descanso de dois segundos está ali de propósito, no código dos dois workers. Ele torna o fluxo visível para uma pessoa.

## 3. Leia a pasta {#_3-read-the-folder}

Clique em qualquer linha. Um painel se abre à direita com os fatos do pedido: o valor, o score, o documento, o lugar,
quando ele foi enviado e a decisão com o motivo.

Em **Event stream** você vê a própria pasta. O nome ao lado do título, algo como `loanRequest-` seguido de um id longo, é
o nome do stream no KurrentDB. Abaixo dele há uma entrada por evento:

| Entrada | O que ela conta |
|---|---|
| `#0 LoanRequested` | Quem pediu, e quanto |
| `#1 CreditChecked` | O score |
| `#2 LoanApproved`, `LoanDenied` ou `ManualApprovalRequired` | O que o Decision Engine fez com o score |

O número é o lugar do evento no stream. Todo o resto do painel é calculado a partir dessas entradas. Feche o painel com o
xis, com a tecla Escape ou com um clique fora dele.

## 4. Decida um pedido você mesmo {#_4-decide-an-application-yourself}

Scores 5 e 6 precisam de uma pessoa. Em média, são 2 de cada 9 pedidos, então simule mais alguns se não houver nenhum.

1. Clique em **Needs review** acima da lista e depois num pedido.
2. O painel agora tem um formulário chamado **Your decision**. Digite o seu nome em **Underwriter** e alguma coisa em
   **Reason**, por exemplo `Stable income`. Os dois são obrigatórios.
3. Clique em **Approve** ou **Deny**. Apertar Enter no campo do nome não faz nada, então você não decide por acidente.
4. O formulário some, e o event stream ganha uma entrada nova, `#3`, com o seu motivo. O campo **Decision** agora diz
   **Manual** e o seu nome.

Entre o clique e a entrada nova, o painel pode mostrar por um instante que a decisão foi registrada e que ele espera o
evento. Nesse ponto a aplicação web já guardou a sua decisão, mas a página só acredita no que lê de volta do KurrentDB.
[Consistência eventual](/pt-BR/concepts/consistency) explica por quê.

O navegador lembra o seu nome para a próxima decisão. Nada confere esse nome: você pode decidir como qualquer pessoa.

**Veja ao vivo.** Abra a aplicação web em duas janelas lado a lado e abra o mesmo pedido em espera nas duas. Decida numa
delas. O formulário some na outra também, sem recarregar.

## 5. Assista ao How it works {#_5-watch-how-it-works}

1. Clique em **How it works** no topo.
2. Clique em **Simulate application**. Um ponto com as iniciais do solicitante sai dos solicitantes e entra no KurrentDB,
   e de lá segue para o Credit Check. Os próximos pontos do mesmo pedido têm a mesma cor.
3. Leia a linha embaixo do desenho, que diz o que acabou de acontecer. O **Event log** à direita guarda os últimos 50.
4. Clique em **3D** para uma vista em três dimensões, se o seu navegador tiver suporte a
   [WebGL](https://developer.mozilla.org/docs/Web/API/WebGL_API).

A página só desenha os eventos que chegam enquanto está aberta. Uma nova visita começa com o desenho vazio e o contador
em zero, não importa o que o KurrentDB tenha. Para ver muitos pontos de uma vez, inicie o Automated Applicants de novo,
como [Rode com o Aspire](/pt-BR/run/aspire#four-more-applications) mostra.

## 6. Faça o mesmo por um terminal {#_6-do-the-same-from-a-terminal}

Os botões chamam uma pequena API HTTP, e você também pode chamá-la. Estes exemplos usam o [curl](https://curl.se/) no
Bash ou o `Invoke-RestMethod` no PowerShell 7. As opções `-k` e `-SkipCertificateCheck` aceitam o certificado de
desenvolvimento.

Envie um pedido:

::: code-group
```sh [Bash]
curl -k -X POST https://localhost:7061/api/applications/simulate
```
```powershell [PowerShell]
Invoke-RestMethod https://localhost:7061/api/applications/simulate `
  -Method Post -SkipCertificateCheck
```
:::

A resposta é o id do pedido novo. O código de status é
[`202 Accepted`](https://developer.mozilla.org/docs/Web/HTTP/Reference/Status/202), ou seja, o pedido está guardado e
mais coisas vão acontecer depois:

```json
{"id":"5f1c2a6e-3b0d-4c7e-9a52-8d1f0e6b7c34"}
```

Leia esse pedido, com o seu próprio id no lugar deste:

::: code-group
```sh [Bash]
ID=5f1c2a6e-3b0d-4c7e-9a52-8d1f0e6b7c34
curl -k https://localhost:7061/api/applications/$ID
```
```powershell [PowerShell]
$id = '5f1c2a6e-3b0d-4c7e-9a52-8d1f0e6b7c34'
Invoke-RestMethod "https://localhost:7061/api/applications/$id" -SkipCertificateCheck
```
:::

Você recebe os mesmos dados que a página mostra. É assim que aparece um pedido encaminhado para análise manual, com
quebras de linha acrescentadas e sem a maior parte do `history`:

```json
{
  "id": "5f1c2a6e-3b0d-4c7e-9a52-8d1f0e6b7c34",
  "applicantName": "Mia Tanaka",
  "nationalId": "1618033988",
  "city": "Melbourne",
  "state": "Victoria",
  "loanAmount": 15000,
  "creditScore": 6,
  "status": "PendingManualReview",
  "decisionType": null,
  "decidedBy": null,
  "reason": "Score of 6 requires manual approval.",
  "submittedAt": "2026-03-02T09:15:02.1184523+00:00",
  "lastUpdatedAt": "2026-03-02T09:15:02.2630917+00:00",
  "streamRevision": 2,
  "history": [
    {
      "type": "LoanRequested",
      "revision": 0,
      "timestamp": "2026-03-02T09:15:02.1184523+00:00",
      "summary": "Mia Tanaka requested $15,000"
    }
  ]
}
```

Se o `status` for `PendingManualReview`, decida o pedido:

::: code-group
```sh [Bash]
curl -k -X POST https://localhost:7061/api/applications/$ID/decision \
  -H "Content-Type: application/json" \
  -d '{"decision":"Approve","underwriter":"Ana","reason":"Stable income"}'
```
```powershell [PowerShell]
$body = @{ decision = 'Approve'; underwriter = 'Ana'; reason = 'Stable income' } |
  ConvertTo-Json
Invoke-RestMethod "https://localhost:7061/api/applications/$id/decision" `
  -Method Post -ContentType 'application/json' -Body $body -SkipCertificateCheck
```
:::

A resposta é `202 Accepted` com o id. Envie o mesmo comando de novo e você recebe
[`409 Conflict`](https://developer.mozilla.org/docs/Web/HTTP/Reference/Status/409) com "This application is no longer
waiting for manual review." (este pedido não espera mais análise manual). Deixe o motivo vazio num pedido que ainda
espera, e você recebe `400 Bad Request` com "Enter an underwriter name and a reason." (informe o nome do analista e um
motivo).

`GET https://localhost:7061/api/applications` devolve a lista inteira.

<div class="deeper">

**Para ir mais fundo:** [Olhe por dentro](/pt-BR/run/look-inside) mostra o mesmo pedido no KurrentDB e nos traces do
painel. [API HTTP e hub](/pt-BR/reference/http-api) lista cada endpoint, campo e código de status.
[A página Applications](/pt-BR/services/underwriting/applications-page) explica o código por trás da tela.

</div>
