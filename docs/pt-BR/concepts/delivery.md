# Duplicatas, novas tentativas e estacionamento

::: tip Em resumo
Um worker pode receber o mesmo evento duas vezes. Não há como evitar, então o trabalho precisa ser seguro para repetir.
Neste exemplo, um evento repetido não consegue acrescentar um segundo score nem uma segunda decisão, porque o KurrentDB
recusa a escrita. Esta página acompanha um evento durante uma queda, mostra o que fica para trás e explica por que os
eventos estacionados merecem um olhar.
:::

## O entregador que quer uma assinatura {#the-courier-who-wants-a-signature}

Um entregador leva pacotes a um escritório e precisa de uma assinatura para cada um. Se ninguém assina, ele volta com o
mesmo pacote no dia seguinte.

Agora pense num momento ruim. O atendente recebe o pacote, abre, guarda tudo na prateleira e desmaia antes de assinar. O
entregador não tem assinatura, então o pacote é entregue de novo. De fora, "ninguém recebeu" e "alguém recebeu e não
conseguiu assinar" parecem a mesma coisa.

O entregador tem duas opções. Entregar cada pacote uma vez e nunca perguntar, e alguns se perdem. Ou entregar até alguém
assinar, e alguns chegam duas vezes.

O software tem as mesmas duas opções, e as [assinaturas persistentes](/pt-BR/concepts/persistent-subscriptions) escolhem a
segunda. Isso se chama **entrega pelo menos uma vez** (at-least-once delivery): todo evento chega, e de vez em quando um
chega de novo. A assinatura do recibo é o **ack**.

| Ordem do trabalho | Se o worker cai no meio | Nome |
|---|---|---|
| Primeiro o ack, depois o trabalho | O evento se perde | No máximo uma vez |
| Primeiro o trabalho, depois o ack | O evento volta | Pelo menos uma vez |

Os workers fazem primeiro o trabalho. Um evento repetido incomoda, mas um evento perdido é um pedido que ninguém nunca
avalia.

## Quando um evento volta {#when-an-event-comes-again}

- **O worker caiu ou perdeu a conexão** antes do ack. O KurrentDB vê a conexão fechar e entrega o evento a outro worker do
  grupo, ou ao mesmo, quando ele volta.
- **A resposta levou mais de 30 segundos.** O KurrentDB envia o evento de novo, até 10 vezes.
- **O KurrentDB reiniciou.** Ele salva a posição de um grupo só de vez em quando, então pode entregar eventos que já
  tinham sido confirmados.
- **Alguém reenviou os eventos estacionados.** Aí a repetição é de propósito.

## Uma queda, passo a passo {#one-crash-step-by-step}

O momento interessante fica entre estas duas linhas do Credit Check:

```csharp
await _kurrentDBClient.AppendToStreamAsync(
    $"loanRequest-{@event.Id:N}",
    StreamState.StreamRevision(resolvedEvent.Event.EventNumber),
    [creditChecked.Serialize()],
    cancellationToken: cancellationToken);

await subscription.Ack(resolvedEvent);
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.CreditCheck/CreditCheckService.cs)

Se o programa parar bem entre as duas, o score está guardado, mas o KurrentDB não sabe que o evento foi tratado.

```mermaid
sequenceDiagram
  participant G as Grupo credit-check
  participant C as Credit Check
  participant S as Stream loanRequest
  G->>C: LoanRequested, número 0
  C->>S: Acrescente CreditChecked, score 6, espero 0
  S-->>C: Guardado como número 1
  Note over C: Cai antes do ack
  Note over C: Inicia de novo
  G->>C: LoanRequested, número 0, de novo
  C->>S: Acrescente CreditChecked, score 2, espero 0
  S-->>C: Recusado, o stream está em 1 ou depois
  C->>G: Nack, estacione este evento
```

1. O Credit Check recebe `LoanRequested`, que é o número 0 no seu stream. Ele sorteia um score, 6, e acrescenta
   `CreditChecked` com "espero 0". O evento é guardado como número 1.
2. O programa para antes do ack. O KurrentDB mantém o evento como não concluído.
3. Enquanto isso, o Decision Engine já viu o score. O pedido segue como se nada tivesse acontecido.
4. O Credit Check inicia de novo, e o evento é entregue outra vez. O código não confere se é uma repetição. Ele sorteia um
   score novo, talvez 2.
5. Ele escreve com "espero 0" de novo. O stream está em 1, ou já mais à frente. O KurrentDB
   [recusa](/pt-BR/concepts/concurrency), e o cliente lança uma `WrongExpectedVersionException`.
6. O bloco `catch` registra o erro no log e estaciona o evento. O grupo passa para o próximo.

O histórico do pedido fica intacto. Ele tem uma solicitação, um score e uma resposta das regras, como se a queda nunca
tivesse acontecido. O score 2 nunca foi guardado, então ninguém consegue agir com base nele.

Uma operação que você pode repetir sem mudar o resultado de novo se chama **idempotente**. A escrita com uma revisão
esperada não é bem isso, porque a segunda tentativa termina em erro, mas o stream acaba igual.

## O que a queda deixa para trás {#what-the-crash-leaves-behind}

O pedido está bem, mas o evento deixa rastros que parecem um problema:

- **Um evento estacionado** no grupo `credit-check`. O motivo começa com "Client explicitly NAK'ed message." e depois diz
  "Append failed due to WrongExpectedVersion", com o stream, a versão que ele esperava e a real.
- **Um erro no log:** "Failed to check credit for", com o id do pedido.
- **Uma linha enganosa** logo antes: "Credit checked for ... with score '2'". O código escreve essa linha antes da escrita
  no stream, então o log mostra um score que nunca foi guardado. Quando o log e o stream discordam, acredite no stream.

Reenviar esse evento estacionado não o resolve. Ele é recusado de novo e estacionado de novo. Você pode deixá-lo onde está
ou [esvaziar os eventos estacionados](/pt-BR/operations/parked-events) depois de olhar todos eles.

## Por que os eventos estacionados merecem um olhar {#why-the-parked-events-deserve-a-look}

O `catch` nos dois workers captura todas as exceções e sempre faz o mesmo:

```csharp
catch (Exception exception)
{
    _logger.LogError(exception, "Failed to check credit for '{EventId}'.", @event?.Id);
    await subscription.Nack(PersistentSubscriptionNakEventAction.Park, exception.Message, resolvedEvent);
}
```

Isso é simples e nunca trava a fila: um evento ruim não consegue parar os que vêm depois. Só que coloca duas coisas bem
diferentes na mesma caixa:

| Por que foi estacionado | O pedido | Do que precisa |
|---|---|---|
| Uma repetição de trabalho já feito | Seguiu em frente | Nada |
| O evento não pôde ser lido | Parado | Uma correção no código, depois um reenvio |
| A escrita falhou por outro motivo, como um tempo esgotado | Parado | Um reenvio |

Vale conhecer a terceira linha. Não há segunda tentativa. Se o KurrentDB estiver ocupado demais para uma única escrita, o
evento é estacionado na hora, e o pedido fica em Submitted ou CreditChecked até que uma pessoa o reenvie. Nada na página
web diz que ele está parado.

Então um evento estacionado é uma pergunta, "este trabalho foi feito?", e o stream do próprio pedido tem a resposta. Se
`CreditChecked` está lá, o trabalho foi feito. Se o stream termina em `LoanRequested`, não foi.
[Eventos estacionados](/pt-BR/operations/parked-events) mostra onde olhar e como reenviar.

::: details Se a escrita estourou o tempo, ela foi guardada ou não?
Um tempo esgotado não diz. O evento pode estar no stream, e só a resposta se perdeu. É a história do pacote mais uma vez,
agora entre o worker e o banco de dados.

A revisão esperada torna seguro descobrir tentando de novo. Se a primeira escrita foi guardada, a segunda é recusada. Se
não foi, a segunda entra.
:::

## Como deixar isso mais organizado {#how-to-make-it-tidier}

Três mudanças separariam o inofensivo do sério. Nenhuma delas está no repositório, que mantém os workers o mais curtos
possível.

**Trate um conflito como concluído.** Se o stream já passou deste evento, alguém já respondeu a ele:

```csharp
// Not in the repository.
catch (WrongExpectedVersionException)
{
    await subscription.Ack(resolvedEvent);
}
```

Isso só está certo enquanto cada etapa puder ser seguida apenas pela etapa seguinte. Num processo com outros eventos, leia
o stream antes e confira se a resposta está mesmo lá.

**Tente de novo antes de estacionar.** Para qualquer outro erro, `PersistentSubscriptionNakEventAction.Retry` pede ao
KurrentDB que envie o evento de novo. Depois de 10 novas tentativas, o próprio KurrentDB o estaciona. Assim um problema
curto se resolve sem uma pessoa, e o que fica estacionado precisa mesmo de uma. O KurrentDB não acrescenta uma espera
entre as tentativas, então as dez podem se esgotar antes que um problema mais longo passe.

**Dê à resposta um id fixo.** O KurrentDB consegue reconhecer uma escrita repetida pelo id do evento. O exemplo cria um id
novo e aleatório a cada vez, então uma repetição parece um evento novo. Se o id fosse calculado a partir do evento que
está sendo respondido, a segunda escrita seria tomada pela primeira, sem nenhum erro.

::: details Como o KurrentDB reconhece uma escrita repetida
Quando uma escrita chega com uma revisão esperada que já não é a última, o KurrentDB olha o evento que já está no lugar
para onde o novo iria. Se ele tem o mesmo id, o KurrentDB entende a escrita como repetição e responde como na primeira
vez, sem guardar nada. Se o id é diferente, ele informa um conflito.

O KurrentDB compara ids, não conteúdos. Com um score aleatório isso importa: a repetição traria o mesmo id e outro score,
o KurrentDB ficaria com o primeiro, e o worker registraria o segundo no log. Uma verificação de crédito de verdade tem o
mesmo problema, e ali ele também custa dinheiro.
[Chamar um birô de crédito de verdade](/pt-BR/beyond/real-credit-checks) desenvolve isso.
:::

::: details E "exatamente uma vez"?
Você verá produtos prometendo entrega exatamente uma vez (exactly-once). Entre duas máquinas, a última mensagem sempre
pode se perder, então quem envia não tem como saber. O que os sistemas conseguem é fazer o efeito acontecer uma vez:
entregar pelo menos uma vez e ignorar as repetições. É o que a revisão esperada faz aqui.

Ela só cobre o que é guardado no KurrentDB. Se o Credit Check também enviasse um e-mail antes da escrita, uma repetição o
enviaria duas vezes. Efeitos fora do stream precisam de proteção própria.
:::

<div class="deeper">

**Para ir mais fundo:** [Eventos estacionados](/pt-BR/operations/parked-events) é o guia prático, e
[O que acontece quando uma parte falha](/pt-BR/operations/failures) trata de cada serviço.

</div>

## Saiba mais {#learn-more}

- KurrentDB, [Assinaturas persistentes: confirmações e mensagens estacionadas](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html)
- KurrentDB, [Acrescentar eventos e idempotência](https://docs.kurrent.io/clients/dotnet/v1.4/appending-events.html)
- Enterprise Integration Patterns, [Idempotent Receiver](https://www.enterpriseintegrationpatterns.com/patterns/messaging/IdempotentReceiver.html)
