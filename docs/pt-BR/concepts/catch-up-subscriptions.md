# Assinaturas catch-up

::: tip Em resumo
O Underwriting, a aplicação web, lê todos os eventos de todos os pedidos desde o começo e depois continua escutando os
novos. Isso é uma assinatura catch-up: um único fluxo de mensagens, primeiro o passado e depois o presente. Quem lembra o
lugar é o leitor, não o banco de dados. Esta página explica o laço que faz isso, o que acontece quando a conexão cai e
como ela difere das assinaturas que os workers usam.
:::

## Ler o livro de registro com o seu próprio marcador {#reading-the-journal-with-your-own-bookmark}

O arquivo do nosso banco mantém um livro de registro com uma linha para cada folha que entra, em ordem. Uma pessoa nova
chega à mesa de análise e quer saber tudo sobre todos os pedidos. Ela abre o livro na primeira página e lê. Depois de um
tempo, chega à última linha. Ela deixa o livro aberto e, sempre que alguém acrescenta uma linha, lê essa também.

O arquivo não sabe até onde ela chegou. Se ela perder o marcador, recomeça da primeira página. Isso custa tempo, mas não
faz mal, porque ler não muda nada.

Compare com as [bandejas](/pt-BR/concepts/persistent-subscriptions) do setor de crédito, em que o arquivista controla
cada cartão e quer uma assinatura. As bandejas são para trabalho que precisa ser feito uma vez. O livro é para quem quer
saber o que aconteceu.

## O laço na aplicação web {#the-loop-in-the-web-app}

`UnderwritingService` é um [serviço em segundo plano](https://learn.microsoft.com/dotnet/core/extensions/workers), código
que roda enquanto a aplicação web rodar. O coração dele é um laço em volta de uma assinatura:

```csharp
var caughtUp = false;
var start = FromAll.Start;
while (!stoppingToken.IsCancellationRequested)
{
    try
    {
        await using var subscription = client.SubscribeToAll(start,
            filterOptions: new SubscriptionFilterOptions(StreamFilter.Prefix(StreamPrefix)),
            cancellationToken: stoppingToken);

        await foreach (var message in subscription.Messages.WithCancellation(stoppingToken))
        {
            switch (message)
            {
                case StreamMessage.Event(var resolved):
                    start = FromAll.After(resolved.OriginalPosition!.Value);
                    // ... apply the event to the read model
                    break;

                case StreamMessage.CaughtUp:
                    // ...
                    caughtUp = true;
                    store.MarkCaughtUp();
                    break;
            }
        }
    }
    // ...
}
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Underwriting.WebApp/UnderwritingService.cs)

Quatro partes dele fazem o trabalho:

- **`FromAll.Start`** é a primeira página do livro, o [log `$all`](/pt-BR/concepts/streams).
- **O filtro** pede os streams cujos nomes começam com `loanRequest-`. O KurrentDB o aplica antes de enviar qualquer
  coisa.
- **`start`** é o marcador. Ele avança a cada evento.
- **`StreamMessage.CaughtUp`** é o KurrentDB dizendo "esse era o passado, daqui em diante é ao vivo".

```mermaid
flowchart TB
  A["Começa no início do $all"] --> B["Lê os eventos guardados"]
  B --> C["Mensagem CaughtUp"]
  C --> D["Espera eventos novos"]
  D -- "evento novo" --> D
  B -- "a conexão cai" --> E["Espera 2 segundos"]
  D -- "a conexão cai" --> E
  E -- "recomeça depois do último evento" --> B
```

## Por que a mensagem CaughtUp importa {#why-the-caughtup-message-matters}

O mesmo laço trata um empréstimo do mês passado e um deste segundo, mas a aplicação web não pode tratá-los igual:

- **Antes de `CaughtUp`,** a lista de pedidos está incompleta. A API HTTP espera, e responde 503 se precisar esperar mais
  de 10 segundos, em vez de mostrar meia lista. Veja [Consistência eventual](/pt-BR/concepts/consistency).
- **Antes de `CaughtUp`,** nada vai para os navegadores abertos. Sem isso, um navegador conectado durante um reinício
  veria todos os pedidos antigos passarem como se fossem novidade. Veja
  [Atualizações ao vivo](/pt-BR/concepts/real-time).

`CaughtUp` é uma mensagem do próprio fluxo, no lugar certo entre o último evento antigo e o primeiro novo. O código não
precisa adivinhar com um temporizador.

::: details Quando não há nada para ler
Num banco sem pedidos, nenhum evento vem antes de `CaughtUp`, então a aplicação fica pronta na hora, com uma lista
vazia.

O KurrentDB pode enviar `CaughtUp` mais de uma vez na mesma assinatura, quando um leitor fica para trás e alcança de novo.
O código está pronto para isso. Ele registra a mensagem no log só na primeira vez, e `MarkCaughtUp` não faz nada na
segunda.
:::

## Quando a conexão cai {#when-the-connection-drops}

Uma assinatura catch-up pode terminar como qualquer conexão. Esta fica dentro de um laço `while`, então o fim dela não é
o fim da história:

```csharp
catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
{
    return;
}
catch (Exception exception)
{
    logger.LogError(exception, "Subscription to '{StreamPrefix}*' dropped; resubscribing.", StreamPrefix);
    await Task.Delay(TimeSpan.FromSeconds(2), stoppingToken);
}
```

O primeiro `catch` é a aplicação web encerrando, o que não é um erro. Qualquer outra coisa vai para o log, e depois de
dois segundos o laço assina de novo. Ele não volta à primeira página. `start` ainda aponta para logo depois do último
evento visto, então ele recebe só o que perdeu.

`caughtUp` continua `true` depois de uma reconexão, de propósito. Os eventos que chegaram durante a pausa são novidade de
verdade para os navegadores abertos, então são enviados.

Os workers passam por uma queda de conexão do mesmo jeito, com
[um laço próprio](/pt-BR/concepts/persistent-subscriptions). A diferença é o marcador: o deles está no KurrentDB, então
eles simplesmente pedem o próximo evento.

::: details Por que nenhum evento é aplicado duas vezes
O laço avança `start` antes de aplicar o evento, não depois. Se algo falhar enquanto o evento é tratado, a próxima
assinatura começa depois daquele evento, e não nele.

Essa ordem combina com este programa. Do contrário, a visão de um pedido ganharia a mesma linha duas vezes no histórico,
porque a [projeção](/pt-BR/concepts/read-models) não confere se já viu um evento.

Duas coisas podem falhar depois do avanço. Um evento que não pode ser lido ou aplicado é registrado como erro no log e
pulado, e o laço segue com o próximo. Uma mensagem para os navegadores que falha encerra a assinatura, e o laço assina de
novo depois daquele evento. Se a mensagem se perdeu, a próxima atualização da página conserta.

Um leitor que escreve num banco de dados escolheria o contrário ou, melhor ainda, salvaria o marcador e o resultado numa
única transação.
:::

::: details O marcador vive na memória
`start` é uma variável. Quando a aplicação web reinicia, ela some, e a lista a que ela pertence também. As duas recomeçam
do nada, o que as mantém em sintonia.

Esse é o desenho correto mais simples, e com algumas centenas de eventos um reinício leva um instante. Só que o tempo
cresce com o histórico, porque todos os eventos já guardados de todos os pedidos são lidos de novo.
[Mais carga](/pt-BR/beyond/scaling) descreve o próximo passo, um modelo de leitura guardado com um marcador guardado,
chamado de **checkpoint**.
:::

::: details Checkpoints numa assinatura com filtro
Com um filtro, o KurrentDB pode ler milhares de eventos sem achar nenhum para enviar. O cliente também pode receber
mensagens `AllStreamCheckpointReached`, que dizem "já olhei até aqui". Um leitor com marcador guardado deve salvar essas
também, ou procuraria no mesmo trecho vazio a cada reinício.

Este laço as ignora. Depois de uma queda de conexão, ele retoma do último evento `loanRequest-` que recebeu, e o
KurrentDB pula o resto mais uma vez. Para uma pausa de alguns segundos, isso não é nada.
:::

## Persistente ou catch-up? {#persistent-or-catch-up}

| | Assinatura persistente | Assinatura catch-up |
|---|---|---|
| Quem lembra o lugar | O KurrentDB | O leitor |
| Usada aqui por | Credit Check, Decision Engine | Underwriting |
| Cada evento vai para | Um worker do grupo | Todos os leitores |
| Resposta por evento | Ack ou nack | Nenhuma |
| Ordem | Em geral, sem promessa | Sempre |
| Quando um evento falha | Nova tentativa ou [estacionamento](/pt-BR/concepts/delivery) | O leitor decide, aqui ele registra um erro no log e pula |
| Recomeçar do início | Apague o grupo e crie-o de novo, a partir de `StreamPosition.Start` | Comece com `FromAll.Start` |

Uma regra prática: use uma assinatura persistente para **trabalho a fazer**, em que cada evento precisa ser tratado uma
vez e vários workers podem dividir a carga. Use uma assinatura catch-up para **conhecimento a manter**, em que cada
leitor monta a própria imagem e precisa de todos os eventos em ordem.

É por isso que a aplicação web usa este tipo. Se duas cópias dela dividissem uma assinatura persistente, cada uma
receberia metade dos eventos, e as duas mostrariam meia lista.

::: details Os workers poderiam usar uma assinatura catch-up?
Sim, e muitos sistemas fazem assim. Cada worker leria `$et-LoanRequested` em ordem e salvaria o próprio lugar.

Ele ganharia uma ordem fixa e controle sobre o ponto em que começa. Teria que construir o que o grupo oferece de graça:
um checkpoint guardado, novas tentativas, um lugar para os eventos que falham e um jeito de dividir o trabalho entre
cópias. Para workers pequenos como estes, o grupo é menos código.
:::

<div class="deeper">

**Para ir mais fundo:** [Modelos de leitura e projeções](/pt-BR/concepts/read-models) mostra o que a aplicação web faz com
esses eventos, e [A lista por trás da página](/pt-BR/services/underwriting/read-model) percorre este serviço linha por
linha.

</div>

## Saiba mais {#learn-more}

- KurrentDB, [Assinaturas catch-up no cliente .NET](https://docs.kurrent.io/clients/dotnet/v1.4/subscriptions.html)
- Microsoft, [Serviços em segundo plano no .NET](https://learn.microsoft.com/dotnet/core/extensions/workers)
