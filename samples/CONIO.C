#include <stdio.h>
#include <conio.h>

/* conio.h demo: clrscr, gotoxy, textcolor, textbackground, getch */
int main(void) {
    int ch;

    textbackground(BLUE);
    clrscr();

    textcolor(YELLOW);
    gotoxy(22, 4);
    cprintf("+------------------------------------+");
    gotoxy(22, 5);
    cprintf("|   TURBO C++ 3.0 CONIO.H DEMO       |");
    gotoxy(22, 6);
    cprintf("+------------------------------------+");

    textcolor(LIGHTCYAN);
    gotoxy(22, 9);
    cprintf("clrscr(), gotoxy(), textcolor() active.");

    textcolor(LIGHTGREEN);
    gotoxy(22, 11);
    cprintf("Press any key (ESC to quit)...");

    while (1) {
        ch = getch();
        if (ch == 27) {
            break;
        }
        gotoxy(22, 14);
        textcolor(WHITE);
        cprintf("Key pressed: ASCII %-3d ('%c')    ",
                ch, (ch >= 32 && ch <= 126) ? ch : '.');
    }

    textbackground(BLACK);
    textcolor(LIGHTGRAY);
    clrscr();
    return 0;
}
