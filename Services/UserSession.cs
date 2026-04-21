using TetrisClone.Models;

namespace TetrisClone.Services;

public class UserSession
{
    public SessionUser? CurrentUser { get; private set; }
    public bool IsAuthenticated => CurrentUser is not null;

    public event Action? Changed;

    public void SignIn(SessionUser user)
    {
        CurrentUser = user;
        Changed?.Invoke();
    }

    public void SignOut()
    {
        CurrentUser = null;
        Changed?.Invoke();
    }
}
