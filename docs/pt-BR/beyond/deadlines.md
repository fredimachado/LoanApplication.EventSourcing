# Pedidos que ninguém decide

::: tip Em resumo
Um score 5 ou 6 manda um pedido para um analista de crédito, e ali ele espera. Nada no exemplo percebe por quanto tempo.
Ele poderia esperar um ano. Um banco de verdade precisa de lembretes, de um prazo e de um evento que diga que o prazo
acabou. Esta página mostra onde esse temporizador poderia ficar e por que a verificação de versão o torna seguro.
:::

## A pasta no fundo da pilha {#the-folder-at-the-bottom-of-the-pile}

Um analista sai de férias com seis pastas na mesa. A mesa de crédito fez a parte dela, a mesa de decisão fez a parte
dela, e as duas consideram o assunto encerrado. O solicitante não recebe notícia. Nenhuma regra foi quebrada, então
nenhum alarme toca.

Os bancos resolvem isso com um hábito. Toda manhã alguém percorre a pilha e olha as datas. Três dias: um lembrete. Duas
semanas: a pasta é encerrada ou vai para outra pessoa, e uma folha com data registra isso.

## O que acontece hoje {#what-happens-today}

Quando o Decision Engine grava `ManualApprovalRequired`, o trabalho dele acabou. O pedido recebe o status **Needs
review**, e a única coisa que pode mudá-lo é uma pessoa clicando em **Approve** ou **Deny**.

A página ajuda um pouco. Há um filtro **Needs review** com uma contagem, e cada linha mostra quando o pedido mudou pela
última vez. Mas a lista põe as mudanças mais recentes primeiro, então o pedido que espera há mais tempo está no fim.

Um programa que só reage a eventos não consegue notar o silêncio. Cada worker aqui acorda porque algo aconteceu. "Nada
aconteceu por duas semanas" não é um evento, até alguém gravar um.

## Dois jeitos de ficar preso {#two-kinds-of-stuck}

| Preso em | Significado | Quem deve agir |
|---|---|---|
| **Needs review** | Uma pessoa não decidiu | O negócio: lembrar, passar para outra pessoa, expirar |
| **Submitted** ou **Credit checked** | Um programa não fez o trabalho dele | Quem opera o sistema |

O segundo tipo é um defeito, não uma decisão demorada. Deixá-lo expirar puniria o solicitante por um worker parado. Ele
pertence aos [alertas](/pt-BR/beyond/monitoring), e
[O que acontece quando uma parte falha](/pt-BR/operations/failures) diz como corrigir. O resto desta página trata do
primeiro tipo.

## Primeiro, lembre {#remind-first}

A data em que o pedido foi encaminhado para análise manual já está guardada, no `Timestamp` de `ManualApprovalRequired`.
Então o primeiro passo não precisa de eventos novos. Ordene esses pedidos por idade, do mais antigo para o mais novo, e
mostre há quanto tempo cada um espera.

O passo seguinte é uma mensagem, como um e-mail para a equipe depois de três dias. Esse já precisa de um evento. Sem um
registro como `ReminderSent`, o programa não sabe, depois de um reinício, se já mandou a mensagem, e as pessoas a recebem
de novo toda manhã.

## Depois, expire {#then-expire}

Passado o prazo, o pedido ganha mais um evento, por exemplo `ReferralExpired`. Use um evento novo, não um `LoanDenied`.
Ninguém olhou o pedido e o achou insuficiente, e daqui a um ano a história não deve afirmar isso. O que se diz ao
solicitante, e se a pasta vai antes para outro analista, é uma pergunta para o banco.

Não calcule a expiração só na tela, como "mais de 14 dias, então mostre como expirado". Aí dois programas poderiam
discordar, a história não diria quando aconteceu, e nada poderia reagir a isso.

## Onde fica o temporizador {#where-the-timer-lives}

Alguma coisa precisa olhar o relógio. Há três lugares habituais:

| Lugar | Bom | Nem tanto |
|---|---|---|
| Uma tarefa em segundo plano na aplicação web | Já tem a lista na memória | Só roda enquanto a aplicação web roda |
| Um worker separado | Um trabalho só, fácil de entender | Precisa de um jeito próprio de achar os pedidos antigos |
| Um agendador com temporizadores guardados | Horários exatos, sobrevive a tudo | Mais uma coisa para instalar e operar |

Para este exemplo, o primeiro basta. Ninguém precisa de um prazo de duas semanas exato até o minuto, e um temporizador
que ficou parado por uma hora simplesmente encontra os pedidos antigos mais tarde.

::: warning Não foi construído
Este esboço não está no repositório, e o evento `ReferralExpired` também não.
[Acrescente um evento novo](/pt-BR/contributing/add-an-event) mostra cada lugar de que um evento novo precisa.
:::

```csharp
public sealed class ReferralDeadline(LoanApplicationStore store, KurrentDBClient client,
    ILogger<ReferralDeadline> logger) : BackgroundService
{
    private static readonly TimeSpan Limit = TimeSpan.FromDays(14);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await store.CaughtUp.WaitAsync(stoppingToken);
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(5));

        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            var now = DateTimeOffset.UtcNow;
            var overdue = store.GetAll().Where(a =>
                a.Status == ApplicationStatus.PendingManualReview && now - a.LastUpdatedAt > Limit);

            foreach (var application in overdue)
                await Expire(application, now, stoppingToken);
        }
    }

    private async Task Expire(LoanApplicationView application, DateTimeOffset now, CancellationToken ct)
    {
        try
        {
            await client.AppendToStreamAsync(
                $"loanRequest-{application.Id:N}",
                StreamState.StreamRevision(application.StreamRevision),
                [new ReferralExpired(application.Id, now).Serialize()],
                cancellationToken: ct);
        }
        catch (Exception exception) when (!ct.IsCancellationRequested)
        {
            // Often someone decided first. Otherwise the next round tries again.
            logger.LogInformation(exception, "'{Id}' was not expired.", application.Id);
        }
    }
}
```

No `Program.cs` da aplicação web, `AddHostedService<ReferralDeadline>()` o iniciaria.

A primeira linha de `ExecuteAsync` importa. Até a aplicação web ter lido todos os eventos antigos, a lista dela está
incompleta. Um pedido poderia parecer à espera de análise manual embora a decisão dele esteja só alguns eventos adiante.

## O analista e o relógio {#the-underwriter-and-the-clock}

E se Jane clicar em **Approve** no mesmo instante em que o temporizador dispara? Os dois gravam com a versão que viram por
último, e o KurrentDB aceita só um. Se Jane chega primeiro, a gravação do temporizador é recusada e nada se perde. Se o
temporizador chega primeiro, Jane recebe um `409` e vê que o pedido expirou. Nunca existe um pedido que seja as duas
coisas.

A mesma verificação torna inofensivas várias cópias da aplicação web. Cada cópia tem o seu temporizador, e cada uma pode
tentar. Uma gravação dá certo e as outras são recusadas. Você não precisa escolher uma cópia para mandar nas outras.
[Versões e conflitos](/pt-BR/concepts/concurrency) explica a verificação.

::: details Mais fundo: por que não pôr um atraso na mensagem
Alguns sistemas de mensagens conseguem entregar uma mensagem mais tarde, por exemplo daqui a 14 dias. As assinaturas do
KurrentDB entregam os eventos conforme eles chegam e não têm esse atraso. Mesmo onde ele existe, uma mensagem atrasada tem
uma fraqueza: é uma promessa feita há duas semanas. Quando ela chega, o pedido pode ter sido decidido, reaberto ou
decidido de novo. Então quem a recebe precisa conferir o estado atual de qualquer jeito, e aí um temporizador que olha o
estado atual é mais simples.
:::

## O que este projeto acrescentaria primeiro {#what-this-project-would-add-first}

1. A idade de cada pedido em análise manual na página, e o mais antigo primeiro no filtro **Needs review**.
2. Um número para "idade do pedido mais antigo em análise", para que alguém seja avisado quando ele cresce.
3. `ReferralExpired` e o temporizador acima, quando o banco tiver decidido o que expirar significa.

## Saiba mais {#learn-more}

- Microsoft, [Background tasks with hosted services](https://learn.microsoft.com/aspnet/core/fundamentals/host/hosted-services)
- Microsoft, [PeriodicTimer](https://learn.microsoft.com/dotnet/api/system.threading.periodictimer)
- NCafe, [Processos que nunca terminam](https://fredimachado.github.io/NCafe/pt-BR/beyond/deadlines), a mesma pergunta
  quando vários serviços estão envolvidos
