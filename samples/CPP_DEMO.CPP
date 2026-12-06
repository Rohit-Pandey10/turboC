#include <iostream.h>
#include <conio.h>

/* C++ (Borland AT&T 2.0 iostream.h) class demo for Turbo C++ 1.01.
   Press F9 to compile and Ctrl+F9 to run. */
class Counter {
private:
    int value;

public:
    Counter(int initial) : value(initial) {}

    void increment(int step = 1) {
        value += step;
    }

    void print() const {
        cout << "Counter value: " << value << endl;
    }
};

int main() {
    clrscr();
    Counter counter(10);
    counter.print();
    counter.increment(5);
    counter.print();
    cout << "C++ compilation and execution succeeded!" << endl;
    getch();
    return 0;
}
