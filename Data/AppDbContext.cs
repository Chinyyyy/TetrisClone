using Microsoft.EntityFrameworkCore;
using TetrisClone.Models;

namespace TetrisClone.Data;

public class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<AppUser> Users => Set<AppUser>();

    // 🔥 AGREGA ESTO
    public DbSet<Score> Scores => Set<Score>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        // USERS
        var user = modelBuilder.Entity<AppUser>();

        user.ToTable("users");

        user.HasKey(x => x.Id);

        user.Property(x => x.Id).HasColumnName("Id");

        user.Property(x => x.Username)
            .HasColumnName("Username")
            .HasMaxLength(32)
            .IsRequired();

        user.Property(x => x.Email)
            .HasColumnName("Email")
            .HasMaxLength(256)
            .IsRequired();

        user.Property(x => x.PasswordHash)
            .HasColumnName("PasswordHash")
            .HasMaxLength(256)
            .IsRequired();

        user.Property(x => x.CreatedAtUtc)
            .HasColumnName("CreatedAtUtc")
            .IsRequired();

        user.Property(x => x.LastLoginAtUtc)
            .HasColumnName("LastLoginAtUtc")
            .IsRequired();

        user.HasIndex(x => x.Username).IsUnique();
        user.HasIndex(x => x.Email).IsUnique();

        // 🔥 SCORES
        var score = modelBuilder.Entity<Score>();

        score.ToTable("scores");

        score.HasKey(x => x.Id);

        score.Property(x => x.Points).IsRequired();

        score.Property(x => x.UserId).IsRequired();

        score.Property(x => x.CreatedAt).IsRequired();

        // 🔗 RELACIÓN
        score.HasOne(x => x.User)
     .WithMany()
     .HasForeignKey(x => x.UserId);
    }
}