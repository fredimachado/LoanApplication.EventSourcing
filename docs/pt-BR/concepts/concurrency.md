# Versões e conflitos

::: tip Em resumo
Duas pessoas podem abrir o mesmo pedido, e as duas podem apertar um botão. Só uma decisão pode valer. Por isso cada escrita
neste exemplo diz qual versão do stream ela espera, e o KurrentDB a recusa se o stream já avançou. Esta página explica
essa verificação, os tipos que o código usa e o que acontece com quem chega em segundo.
:::

## Dois analistas, uma pasta {#two-underwriters-one-folder}

Jane e Sam levam, cada um, uma cópia da última folha da [pasta](/pt-BR/concepts/event-sourcing) de Olivia para a mesa. É a
folha 2: "uma pessoa precisa decidir". Jane lê e escreve "Aprovado". Sam lê a mesma folha e escreve "Negado".

Sem uma regra, as duas folhas entram na pasta, e o empréstimo de Olivia fica aprovado e negado.

O arquivo tem uma regra. Quem traz uma folha precisa dizer "acrescente isto como folha 3". Jane chega primeiro. Ainda não
há folha 3, então o arquivista guarda a dela. Depois vem Sam: "acrescente isto como folha 3". O arquivista olha. "A folha
3 já está aqui. Leia-a primeiro." A folha de Sam não entra.

Ninguém precisou trancar a pasta, e ninguém esperou. O conflito foi descoberto no último momento, quando a segunda folha
chegou. Isso se chama
[concorrência otimista](https://en.wikipedia.org/wiki/Optimistic_concurrency_control): suponha que vai dar certo e
confira no final.

## A verificação no código {#the-check-in-the-code}

Quando um analista de crédito decide, a aplicação web olha a sua visão do pedido, que sabe a
[revisão](/pt-BR/concepts/streams) do último evento que viu. Ela envia esse número com o evento novo:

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
    return Results.Conflict(new { error = "This application changed while you were deciding. Refresh and try again." });
}
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/Applications/ApplicationEndpoints.cs)

"Acrescente isto só se o último evento for o número 2." O KurrentDB confere e acrescenta num passo só, então nada consegue
entrar no meio. Se o stream já está em 3, ele não guarda nada, e o cliente lança uma `WrongExpectedVersionException`.

```mermaid
sequenceDiagram
  participant J as Jane
  participant W as Underwriting
  participant K as KurrentDB
  participant S as Sam
  Note over K: O stream está na revisão 2
  J->>W: Aprovar
  S->>W: Negar
  W->>K: Acrescente LoanApproved, espero 2
  K-->>W: Guardado como revisão 3
  W->>K: Acrescente LoanDenied, espero 2
  K-->>W: Recusado, o stream está em 3
  W-->>J: 202 Accepted
  W-->>S: 409 Conflict
```

O navegador de Sam mostra a mensagem e carrega o pedido de novo. Assim que a lista da aplicação web alcança os eventos, o
que leva um instante, ele diz quem decidiu.

## As quatro expectativas {#the-four-expectations}

O KurrentDB aceita quatro tipos de expectativa. O exemplo usa três deles:

| Expectativa | Significa | Usada por |
|---|---|---|
| `StreamState.Any` | Acrescente, haja o que houver | Automated Applicants, para `LoanRequested` |
| `StreamState.NoStream` | Só se o stream não existir | "Simulate application", para `LoanRequested` |
| `StreamState.StreamRevision(n)` | Só se o último evento for o número `n` | Credit Check, Decision Engine, decisões manuais |
| `StreamState.StreamExists` | Só se o stream existir | Ninguém |

`Any` desliga a verificação. O Automated Applicants a usa para um stream cujo nome acabou de ser feito com um id novo e
aleatório, então não pode haver outro escritor. `NoStream` diz a mesma coisa com mais exatidão, "este precisa ser o
primeiro evento", e é a que a aplicação web usa.

## Os workers também a usam {#the-workers-use-it-too}

O Credit Check não disputa com pessoas, mas tem o mesmo problema. O mesmo `LoanRequested` pode
[chegar duas vezes](/pt-BR/concepts/delivery), e um pedido não pode ganhar dois scores. Então ele usa o número do evento a
que está respondendo:

```csharp
await _kurrentDBClient.AppendToStreamAsync(
    $"loanRequest-{@event.Id:N}",
    StreamState.StreamRevision(resolvedEvent.Event.EventNumber),
    [creditChecked.Serialize()],
    cancellationToken: cancellationToken);
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs)

Em palavras: "esta é a resposta ao evento 0, então guarde-a só se o evento 0 ainda for o último". A primeira resposta vira
o evento 1. Uma segunda resposta ao evento 0 nunca pode ser guardada.

O Decision Engine faz o mesmo com o número de `CreditChecked`. Juntas, essas verificações dão a todo pedido a mesma forma:
uma solicitação, no máximo um score, no máximo uma resposta das regras e no máximo uma decisão de uma pessoa.

::: details Isso torna o processo rígido
"Só se nada mais aconteceu desde então" exige mais do que "só se ainda não houver um score". Hoje as duas coisas são
iguais, porque o processo é uma linha só, sem passos ao lado.

Suponha que você acrescente um evento que pode vir a qualquer hora, como `ApplicantAddedNote`. Uma nota guardada logo
depois de `LoanRequested` levaria o stream à revisão 1, e o KurrentDB recusaria a escrita do Credit Check, que espera 0. O
worker entende toda recusa como "já foi tratado". Ele confirmaria o evento, e o pedido ficaria sem score, sem nenhum erro
no log e sem nada estacionado. Num processo assim, um serviço deve ler o stream, conferir que ainda não há score e
acrescentar com a revisão que acabou de ler. Se isso falhar, deve ler de novo e repetir.
[Acrescente um evento novo](/pt-BR/contributing/add-an-event) encontra essa questão.
:::

## Dois caminhos até um 409 {#two-ways-to-get-a-409}

Um analista que chega em segundo pode ser barrado em dois lugares:

1. **Pela visão.** Se a outra decisão já chegou à lista da aplicação web, `ManualDecision.Decide` vê que o status não é
   mais `PendingManualReview`: "This application is no longer waiting for manual review." (o pedido não espera mais por
   análise manual).
2. **Pelo KurrentDB.** Se a outra decisão foi guardada há um instante e a lista ainda não sabe, a escrita é recusada:
   "This application changed while you were deciding. Refresh and try again." (o pedido mudou enquanto você decidia).

A primeira verificação dá uma resposta clara e rápida. A segunda é a que dá certeza. Sem a primeira, a segunda ainda
impediria uma decisão dupla. Sem a segunda, haveria um curto intervalo em que as duas poderiam passar.

::: details O navegador não diz qual versão mostrou
A requisição leva a decisão, o nome e o motivo, mas não a revisão que estava na tela. A aplicação web usa a revisão da sua
própria visão no momento em que a requisição chega.

Aqui isso não faz diferença, porque nada pode acontecer entre "precisa de análise" e "decidido". Num processo em que os
dados podem mudar enquanto uma pessoa os lê, como um valor de empréstimo corrigido, o navegador deve enviar a revisão que
mostrou. Do contrário, alguém poderia aprovar um valor que nunca viu. Em HTTP, isso costuma ser feito com um
[cabeçalho `If-Match`](https://developer.mozilla.org/docs/Web/HTTP/Reference/Headers/If-Match).
:::

## Por que não travar o pedido? {#why-not-lock-the-application}

O outro caminho é **pessimista**: quando Jane abre o pedido, trave-o e não deixe mais ninguém entrar até ela terminar.

| | Otimista, como aqui | Um lock |
|---|---|---|
| Duas pessoas abrem o mesmo | As duas podem ler | A segunda fica de fora |
| Duas pessoas decidem | A segunda é recusada no final | Impedido enquanto o lock durar |
| Alguém abre e vai para casa | Nada acontece | Travado até expirar |
| Trabalho perdido num conflito | Um nome e um motivo | Nenhum |

Um lock vale a pena quando um conflito jogaria fora uma hora de trabalho. Aqui ele custa alguns segundos, e dois analistas
raramente escolhem o mesmo pedido no mesmo momento. Para os workers, um lock acrescentaria uma segunda coisa que pode
falhar.

::: details Tentar de novo ou avisar alguém?
Depois de um conflito, há duas respostas honestas. Se a operação ainda faz sentido no novo estado, leia de novo e repita.
Se não faz, avise a pessoa.

A aplicação web sempre avisa a pessoa, porque uma decisão tomada com fatos antigos deve ser refeita por alguém. Os workers
não fazem nenhuma das duas. Eles [confirmam o evento](/pt-BR/concepts/delivery) e seguem em frente, porque ali um conflito
significa que o trabalho já foi feito.
:::

<div class="deeper">

**Para ir mais fundo:** [Duplicatas, novas tentativas e estacionamento](/pt-BR/concepts/delivery) acompanha um evento
repetido até esta verificação, e [Decisões manuais](/pt-BR/services/underwriting/manual-decision) percorre o endpoint do
começo ao fim.

</div>

## Saiba mais {#learn-more}

- KurrentDB, [Concorrência ao acrescentar eventos](https://docs.kurrent.io/clients/dotnet/v1.4/appending-events.html)
- Martin Fowler, [Optimistic Offline Lock](https://martinfowler.com/eaaCatalog/optimisticOfflineLock.html)
