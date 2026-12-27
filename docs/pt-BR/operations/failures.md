# O que acontece quando uma parte falha

::: tip Em resumo
Nenhum programa deste exemplo chama outro, então um programa parado não quebra o resto. O trabalho dele espera no
KurrentDB, o banco de dados que guarda os eventos, e continua quando o programa volta. O próprio KurrentDB é a exceção.
Enquanto ele está fora, nada pode ser gravado. Quando ele volta, todos os programas que leem dele se reconectam sozinhos.
:::

## Quando uma mesa fica vazia {#when-a-desk-is-empty}

Pense no banco em que cada pedido é uma pasta de papel e a equipe só acrescenta folhas com data. Se a pessoa da mesa de
crédito vai para casa doente, as pastas se acumulam naquela mesa. O balcão continua recebendo pedidos novos, e o
analista de crédito continua decidindo as pastas que já estão com ele. Quando a pessoa volta, ela dá conta da pilha, e
nada se perde.

Se a sala do arquivo está trancada, todo mundo para. A sala do arquivo deste exemplo é o
[KurrentDB](https://www.kurrent.io/).

## Cada parte de relance {#each-part-at-a-glance}

| Parado | O que ainda funciona | O que espera | Como se recupera |
|---|---|---|---|
| Credit Check | Pedidos novos, decisões manuais | Pedidos ficam em **Submitted** | Inicie. Ele dá conta da pilha |
| Decision Engine | Tudo antes da decisão | Pedidos ficam em **Credit checked** | Inicie. Ele dá conta da pilha |
| Underwriting | Scores e decisões automáticas | Pedidos em análise manual e tudo o que está na tela | Inicie. Ele lê todos os eventos de novo |
| Automated Applicants | Todo o resto | Nada | Nada a recuperar |
| KurrentDB | Ler a página como estava | Tudo o que grava | `docker start`. Os outros programas se reconectam sozinhos |

Você pode experimentar cada caso com os exercícios de [Quebre você mesmo](/pt-BR/run/break-it).

## O Credit Check para {#credit-check-stops}

Pedidos novos continuam chegando, porque o Automated Applicants e o botão **Simulate application** gravam direto no
KurrentDB. Eles ficam em **Submitted**. O Decision Engine não tem nada novo para fazer, e um analista ainda pode decidir
os pedidos que já foram encaminhados para análise manual.

Os eventos que esperam estão seguros. O Credit Check lê por uma
[assinatura persistente](/pt-BR/concepts/persistent-subscriptions), uma assinatura cuja posição o KurrentDB guarda no
servidor, num grupo chamado `credit-check`. O grupo lembra o que já foi tratado enquanto nenhum worker está conectado.

Quando o Credit Check volta, o KurrentDB entrega a ele os eventos que esperavam. Ele trata um de cada vez e faz uma
pausa de dois segundos depois de cada um, então dez pedidos em espera levam pouco mais de 20 segundos.

Se o programa para no meio de um pedido, o KurrentDB não recebe resposta para aquele evento e o entrega de novo.
[Uma queda entre dois passos](#a-crash-between-two-steps) diz o que acontece então.

## O Decision Engine para {#the-decision-engine-stops}

É a mesma história um passo adiante. Os pedidos recebem um score e ficam em **Credit checked**. O grupo
`decision-engine` guarda o lugar, e o worker recupera o atraso depois de reiniciar.

## A aplicação web para {#the-web-app-stops}

Os scores e as decisões automáticas continuam. Só as pessoas são afetadas:

- Uma página aberta mostra **Reconnecting…** e mantém a lista que tinha. O navegador tenta de novo na hora, depois em
  1 segundo, 2 segundos, e assim por diante até uma tentativa a cada 5 segundos. Ele nunca desiste.
- **Simulate application** diz "Could not reach the web app."
- Os pedidos em análise manual esperam, já que ninguém pode decidi-los.

Quando a aplicação web inicia, ela não tem nada na memória. Ela lê cada evento de `loanRequest-` desde o começo e
reconstrói a lista. Até isso terminar, a API segura cada requisição por até 10 segundos e então responde `503` com
"Read model is still loading". A página pergunta de novo a cada 3 segundos. Assim que o navegador se conecta, ele
carrega a lista inteira, então também mostra o que aconteceu enquanto a aplicação web estava fora. A
[página How it works](/pt-BR/services/underwriting/flow-page) não repete isso: os pontos só se movem para eventos que
chegam enquanto a página está conectada.

## O Automated Applicants para no meio {#automated-applicants-stops-halfway}

Cada um dos quatro pedidos é gravado separadamente, com cerca de um segundo entre eles. Digamos que o programa pare
depois de dois. Esses dois estão completos e passam pelos passos normais. Os outros dois nunca foram enviados, e nada
lembra que eles faltavam.

Rodar o programa de novo não continua de onde parou. Ele envia os quatro outra vez com ids novos, então Alice Spencer e
Bob Johnson passam a ter dois pedidos cada. Para dados de exemplo, tudo bem. Uma importação de verdade precisaria de um
id estável para cada pedido, para que uma segunda execução visse o que já estava lá.

Uma gravação que falha também encerra o programa, porque nada em
[`AutomatedLoanRequests.cs`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AutomatedApplicants/AutomatedLoanRequests.cs) captura o erro.

## O KurrentDB para {#kurrentdb-stops}

### O que o visitante vê {#what-the-visitor-sees}

A página ainda abre e lista todos os pedidos, já que a aplicação web responde da memória. O selo ainda diz **Live**,
porque ele informa a conexão entre o navegador e a aplicação web. Mas nada se move:

- **Simulate application** mostra "The server answered 500." depois de alguns segundos.
- Decidir um pedido em análise manual mostra a mesma mensagem, e a decisão **não** é guardada. Tente de novo mais tarde.

Os eventos que já foram guardados estão seguros enquanto o contêiner existir. Para trazer o KurrentDB de volta com os
eventos, inicie esse mesmo contêiner com o Docker. O primeiro comando mostra o nome dele:

```sh
docker ps -a --filter name=eventstore
docker start eventstore-<code>
```

::: warning Não o inicie pelo painel
**Start** no painel do Aspire troca o contêiner parado por outro, novo e vazio, e os pedidos somem.
[Apague os dados](/pt-BR/operations/reset#you-may-lose-the-data-without-asking) lista os outros casos em que isso
acontece.
:::

### Os workers voltam sozinhos {#the-workers-come-back-by-themselves}

Os dois workers e a aplicação web leem dentro de um laço. Quando uma assinatura falha, o programa registra o erro no log,
espera dois segundos e assina de novo. Nos workers, o laço termina assim:

```csharp
    catch (Exception exception)
    {
        logger.LogError(exception,
            "Subscription to '{StreamName}' in group '{GroupName}' dropped; resubscribing.",
            streamName, groupName);
    }

    await Task.Delay(RetryDelay, stoppingToken);
}
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.Shared/PersistentSubscriptionExtensions.cs)

Enquanto o KurrentDB está fora, você vê esse erro de novo a cada poucos segundos, no **credit-check**, no
**decision-engine** e no **underwriting**. Quando o KurrentDB responde, cada um registra que está assinando, e o trabalho
continua de onde parou. Os workers seguem da posição do seu grupo, a aplicação web da última posição que viu. Os pedidos
que estavam parados em **Submitted** ou **Credit checked** recebem o próximo passo. Você não precisa reiniciar nada.

`/health` verifica se o programa consegue ler do KurrentDB. Ele responde `503` enquanto o KurrentDB está fora e volta ao
normal assim que ele retorna.

::: details Mais fundo: o evento que um worker estava tratando
A conexão pode cair enquanto um worker trata um evento. O que acontece então depende de até onde ele chegou:

- **O resultado ainda não estava guardado.** A gravação falha. O worker tenta estacionar o evento, mas isso também precisa
  do KurrentDB, então falha também, e a assinatura cai. Depois da reconexão, o evento é entregue de novo e tratado.
- **O resultado estava guardado, mas o ack se perdeu.** O evento também é entregue de novo. Desta vez o KurrentDB recusa a
  gravação, porque o resultado já está lá, e o worker registra "was already handled" no log.

Há um caso no meio. Se só a gravação falha, por exemplo porque o KurrentDB esteve ocupado demais por um instante,
estacionar funciona. O evento então fica [estacionado](/pt-BR/operations/parked-events) depois dessa única tentativa,
embora não haja nada de errado com ele, e espera até alguém o reenviar.
:::

### O que o grupo lembra depois de um reinício {#what-the-group-remembers-after-a-restart}

Um grupo não salva a sua posição depois de cada evento. Com as configurações padrão que o exemplo usa, o KurrentDB grava
um **checkpoint**, a posição salva, só depois de pelo menos 10 eventos tratados. Então, quando o KurrentDB reinicia, um
grupo pode voltar um pouco:

- **Existe um checkpoint.** Os eventos tratados depois dele, até uns 9, são entregues de novo.
- **Ainda não existe checkpoint**, porque menos de 10 eventos foram tratados desde que o grupo foi criado. O grupo
  recomeça onde um grupo novo começa, no primeiro evento, e todos os eventos são entregues de novo.

Nada se perde e nada acontece duas vezes. Cada um desses pedidos já tem o próximo evento, então o KurrentDB recusa a
gravação do worker. O worker registra "Event 0 in 'loanRequest-…' was already handled." no log e segue em frente. Uma
fileira dessas linhas depois de um reinício é normal.

## O primeiro início de um worker {#a-worker-s-first-start}

Os quatro programas iniciam assim que o KurrentDB está pronto, e o Automated Applicants grava o primeiro pedido na hora.
Essa gravação pode chegar antes de o Credit Check criar o seu grupo. Não faz diferença, porque um grupo novo começa no
primeiro evento do seu stream, e não no momento em que foi criado. O código pede isso com
`startFrom: StreamPosition.Start`. [Assinaturas persistentes](/pt-BR/concepts/persistent-subscriptions) trata das
configurações.

Se o KurrentDB está totalmente inacessível quando um worker inicia, a criação do grupo falha. O worker registra o erro no
log e tenta de novo a cada dois segundos, no mesmo laço de cima, até o KurrentDB responder.

## Uma queda entre dois passos {#a-crash-between-two-steps}

Para cada evento, um worker faz duas coisas: grava o resultado e depois diz "pronto" ao KurrentDB, o **ack**. Ele pode
parar entre as duas. O KurrentDB entrega o evento de novo, e o worker calcula um novo score sorteado. Mas ele grava com
a condição "só se o pedido ainda estiver na versão que eu li". Já não está, então o KurrentDB recusa a gravação e o
pedido fica com o primeiro score. O worker vê a recusa, registra no log que o evento já foi tratado e o confirma.

<div class="deeper">

**Para ir mais fundo:** [Duplicatas, novas tentativas e estacionamento](/pt-BR/concepts/delivery) acompanha esse caso
passo a passo, e [O que vigiar em produção](/pt-BR/beyond/monitoring) diz como notar um pedido parado antes que um
cliente note.

</div>

## Saiba mais {#learn-more}

- KurrentDB, [Persistent subscriptions](https://docs.kurrent.io/server/v26.1/features/persistent-subscriptions.html)
- Microsoft, [Worker services in .NET](https://learn.microsoft.com/dotnet/core/extensions/workers)
- Aspire, [Resource lifetimes](https://aspire.dev/app-host/resource-lifetimes/)
