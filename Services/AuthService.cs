using Microsoft.EntityFrameworkCore;
using TetrisClone.Data;
using TetrisClone.Models;

namespace TetrisClone.Services;

public class AuthService(
    IConfiguration configuration,
    AppDbContext context,
    ILogger<AuthService> logger)
{
public bool IsCloudDatabaseConfigured()
{
    var cs = configuration.GetConnectionString("Postgres");
    return !string.IsNullOrWhiteSpace(cs);
}

    public async Task<AuthResult> RegisterAsync(RegisterRequest input)
    {
        if (!IsCloudDatabaseConfigured())
        {
            return new AuthResult(false, "Configura primero ConnectionStrings:Postgres con tu base PostgreSQL.");
        }

        if (string.IsNullOrWhiteSpace(input.Username) ||
            string.IsNullOrWhiteSpace(input.Email) ||
            string.IsNullOrWhiteSpace(input.Password))
        {
            return new AuthResult(false, "Todos los campos son obligatorios.");
        }

        var username = input.Username.Trim();
        var email = input.Email.Trim().ToLowerInvariant();

        try
        {
            var usernameTaken = await context.Users
                .AnyAsync(x => x.Username.ToLower() == username.ToLower());

            if (usernameTaken)
            {
                return new AuthResult(false, "Ese nombre de usuario ya existe.");
            }

            var emailTaken = await context.Users
                .AnyAsync(x => x.Email == email);

            if (emailTaken)
            {
                return new AuthResult(false, "Ese correo ya está registrado.");
            }

            var user = new AppUser
            {
                Username = username,
                Email = email,
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(input.Password),
                CreatedAtUtc = DateTime.UtcNow,
                LastLoginAtUtc = DateTime.UtcNow
            };

            context.Users.Add(user);
            await context.SaveChangesAsync();

            return new AuthResult(true, "Cuenta creada correctamente.", ToSessionUser(user));
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Error creating account for {Email}", email);
            return new AuthResult(false, "Error al registrar usuario.");
        }
    }

    public async Task<AuthResult> LoginAsync(LoginRequest input)
    {
        if (!IsCloudDatabaseConfigured())
        {
            return new AuthResult(false, "Configura primero ConnectionStrings:Postgres con tu base PostgreSQL.");
        }

        if (string.IsNullOrWhiteSpace(input.Email) ||
            string.IsNullOrWhiteSpace(input.Password))
        {
            return new AuthResult(false, "Correo y contraseña son obligatorios.");
        }

        var email = input.Email.Trim().ToLowerInvariant();

        try
        {
            var user = await context.Users
                .FirstOrDefaultAsync(x => x.Email == email);

            if (user is null || !BCrypt.Net.BCrypt.Verify(input.Password, user.PasswordHash))
            {
                return new AuthResult(false, "Correo o contraseña incorrectos.");
            }

            user.LastLoginAtUtc = DateTime.UtcNow;
            await context.SaveChangesAsync();

            return new AuthResult(true, $"Bienvenido, {user.Username}.", ToSessionUser(user));
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Error signing in {Email}", email);
            return new AuthResult(false, "Error al iniciar sesión.");
        }
    }

    private static SessionUser ToSessionUser(AppUser user)
    {
        return new SessionUser(user.Id, user.Username, user.Email, user.CreatedAtUtc);
    }
}